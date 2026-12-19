"""
Builds the exact 30.00-second 48kHz 16-bit stereo master trailer mix:
  - Resamples & trims all 8 WinRT OneCore male VO clips (compacts long dead pauses cleanly)
  - Synthesizes an original D-Dorian/minor claymation trailer score
  - Places synced procedural SFX (cork pop, bounce clink, gas ignition, spike snap,
    pentagram flare, chest latch + coins, alchemy bubble chime, massive breach collapse)
  - Auto-ducks music -8.5 dB under VO + soft tanh peak limiter
  - Writes `trailer/audio/master_mix_30s.wav` and `trailer/shot_timings.json`
"""
import json
import os
import wave
import numpy as np

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
AUDIO_DIR = os.path.join(ROOT, "trailer", "audio")
TIMINGS_PATH = os.path.join(ROOT, "trailer", "shot_timings.json")
OUT_WAV = os.path.join(AUDIO_DIR, "master_mix_30s.wav")

SR = 48000
DUR = 30.0
N = int(SR * DUR)
RNG = np.random.default_rng(42)


def load_vo(filename, max_pause_s=0.22, speed=1.0):
    path = os.path.join(AUDIO_DIR, filename)
    with wave.open(path, "rb") as w:
        sr_in = w.getframerate()
        raw = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768.0
        if w.getnchannels() > 1:
            raw = raw.reshape(-1, w.getnchannels()).mean(axis=1)

    # Trim leading/trailing silence
    active = np.where(np.abs(raw) > 0.015)[0]
    if len(active) == 0:
        return np.zeros(1, dtype=np.float32)
    i0 = max(0, active[0] - int(0.025 * sr_in))
    i1 = min(len(raw), active[-1] + int(0.05 * sr_in))
    raw = raw[i0:i1]

    # Compact excessively long internal TTS pauses so pacing stays trailer-tight
    win = int(0.02 * sr_in)
    max_silent = int(max_pause_s * sr_in)
    out_chunks = []
    silent_run = 0
    for k in range(0, len(raw), win):
        blk = raw[k:k + win]
        if np.max(np.abs(blk)) < 0.014:
            silent_run += len(blk)
            if silent_run <= max_silent:
                out_chunks.append(blk)
        else:
            silent_run = 0
            out_chunks.append(blk)
    compact = np.concatenate(out_chunks) if out_chunks else raw

    # Linear resample to 48kHz (with optional gentle speed factor)
    new_len = max(1, int(len(compact) * (SR / sr_in) / speed))
    xp = np.linspace(0.0, 1.0, len(compact), dtype=np.float32)
    xnew = np.linspace(0.0, 1.0, new_len, dtype=np.float32)
    y = np.interp(xnew, xp, compact).astype(np.float32)

    # Normalize RMS slightly + short fades to prevent clicks
    rms = float(np.sqrt(np.mean(y * y)) + 1e-6)
    y *= min(2.4, 0.19 / rms)
    y = np.clip(y, -0.95, 0.95)
    fade = min(len(y) // 4, int(0.015 * SR))
    if fade > 1:
        y[:fade] *= np.linspace(0, 1, fade, dtype=np.float32)
        y[-fade:] *= np.linspace(1, 0, fade, dtype=np.float32)
    return y


def add_stereo(buf, sig, start_s, gain=1.0, pan=0.0):
    i0 = int(start_s * SR)
    if i0 >= N:
        return
    if sig.ndim == 1:
        l_g = gain * np.cos((pan + 1.0) * np.pi * 0.25)
        r_g = gain * np.sin((pan + 1.0) * np.pi * 0.25)
        n = min(len(sig), N - i0)
        if n <= 0:
            return
        buf[i0:i0 + n, 0] += sig[:n] * l_g
        buf[i0:i0 + n, 1] += sig[:n] * r_g
    else:
        n = min(sig.shape[0], N - i0)
        if n <= 0:
            return
        buf[i0:i0 + n] += sig[:n] * gain


def lp_onepole(x, cutoff_hz):
    rc = 1.0 / (2.0 * np.pi * cutoff_hz)
    dt = 1.0 / SR
    a = dt / (rc + dt)
    out = np.empty_like(x)
    y = 0.0
    for i in range(len(x)):
        y += a * (x[i] - y)
        out[i] = y
    return out


def env_ad(n, attack_s, decay_pow=2.2):
    t = np.arange(n, dtype=np.float32) / SR
    a = np.clip(t / max(1e-4, attack_s), 0.0, 1.0)
    d = np.clip(1.0 - (np.arange(n, dtype=np.float32) / max(1, n - 1)), 0.0, 1.0) ** decay_pow
    return a * d


def synth_pizz(freq, dur_s=0.30):
    n = int(dur_s * SR)
    t = np.arange(n, dtype=np.float32) / SR
    sig = (
        0.65 * np.sin(2 * np.pi * freq * t)
        + 0.26 * np.sin(2 * np.pi * freq * 2.0 * t) * np.exp(-t * 14)
        + 0.12 * np.sin(2 * np.pi * freq * 3.0 * t) * np.exp(-t * 24)
    )
    return sig * env_ad(n, 0.005, 3.0)


def synth_celesta(freq, dur_s=0.95):
    n = int(dur_s * SR)
    t = np.arange(n, dtype=np.float32) / SR
    sig = (
        0.60 * np.sin(2 * np.pi * freq * t)
        + 0.26 * np.sin(2 * np.pi * freq * 2.0 * t) * np.exp(-t * 5.2)
        + 0.14 * np.sin(2 * np.pi * freq * 3.01 * t) * np.exp(-t * 9.5)
    )
    return sig * env_ad(n, 0.008, 2.3)


def synth_taiko(dur_s=0.62, f0=115.0, f1=42.0):
    n = int(dur_s * SR)
    t = np.arange(n, dtype=np.float32) / SR
    freq = f1 + (f0 - f1) * np.exp(-t * 14.0)
    ph = 2 * np.pi * np.cumsum(freq) / SR
    body = np.sin(ph) * env_ad(n, 0.004, 2.4)
    hit = RNG.normal(0, 1, n).astype(np.float32)
    hit = hit * np.exp(-t * 28.0) * 0.22
    return body + hit


def synth_explosion(dur_s=1.4, power=1.0):
    n = int(dur_s * SR)
    t = np.arange(n, dtype=np.float32) / SR
    sub = np.sin(2 * np.pi * np.cumsum(32 + 125 * np.exp(-t * 9.0)) / SR) * env_ad(n, 0.006, 1.8)
    noise = RNG.normal(0, 1, n).astype(np.float32)
    # Chunked lowpass rumble
    rumble = np.convolve(noise, np.ones(18, dtype=np.float32) / 18.0, mode="same")
    crackle = noise * np.exp(-t * 6.5) * 0.45
    return np.clip((sub * 0.85 + rumble * 1.15 * np.exp(-t * 2.4) + crackle) * power, -1.2, 1.2)


def synth_coin_cascade(count=9):
    n = int(1.1 * SR)
    out = np.zeros(n, dtype=np.float32)
    freqs = [1046.5, 1318.5, 1568.0, 1760.0, 2093.0]
    for i in range(count):
        t0 = int(i * 0.068 * SR + RNG.integers(0, int(0.02 * SR)))
        m = int(0.24 * SR)
        if t0 + m >= n:
            break
        t = np.arange(m, dtype=np.float32) / SR
        f = freqs[i % len(freqs)] * (1.0 + float(RNG.uniform(-0.02, 0.03)))
        ding = (np.sin(2 * np.pi * f * t) + 0.35 * np.sin(2 * np.pi * f * 1.5 * t)) * env_ad(m, 0.003, 3.2)
        out[t0:t0 + m] += ding * 0.32
    return out


def synth_bounce_clink():
    n = int(0.20 * SR)
    t = np.arange(n, dtype=np.float32) / SR
    return (np.sin(2 * np.pi * 1680 * t) + 0.5 * np.sin(2 * np.pi * 2420 * t)) * env_ad(n, 0.002, 4.5) * 0.45


def synth_cork_pop():
    n = int(0.14 * SR)
    t = np.arange(n, dtype=np.float32) / SR
    f = 220 + 480 * np.exp(-t * 22.0)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * env_ad(n, 0.002, 3.5) * 0.65


def synth_spike_snap():
    n = int(0.25 * SR)
    t = np.arange(n, dtype=np.float32) / SR
    clang = np.sin(2 * np.pi * 620 * t) * np.exp(-t * 22) + np.sin(2 * np.pi * 1340 * t) * np.exp(-t * 28) * 0.6
    thud = np.sin(2 * np.pi * np.cumsum(55 + 160 * np.exp(-t * 24)) / SR) * np.exp(-t * 14)
    return (clang * 0.45 + thud * 0.7) * 0.7


def synth_pentagram_hum():
    n = int(1.6 * SR)
    t = np.arange(n, dtype=np.float32) / SR
    sig = (
        np.sin(2 * np.pi * 146.83 * t) * 0.45
        + np.sin(2 * np.pi * 207.65 * t) * 0.35
        + np.sin(2 * np.pi * 587.33 * t) * 0.16 * (0.6 + 0.4 * np.sin(2 * np.pi * 7.0 * t))
    )
    return sig * env_ad(n, 0.08, 1.5) * 0.48


def synth_gas_whoosh():
    n = int(0.95 * SR)
    t = np.arange(n, dtype=np.float32) / SR
    noise = RNG.normal(0, 1, n).astype(np.float32)
    hiss = np.convolve(noise, np.ones(6, dtype=np.float32) / 6.0, mode="same")
    return hiss * env_ad(n, 0.09, 1.8) * 0.55


def build_music():
    music = np.zeros((N, 2), dtype=np.float32)

    # Warm ambient D2/A2/E3 drone across whole trailer
    t = np.arange(N, dtype=np.float32) / SR
    drone = (
        0.16 * np.sin(2 * np.pi * 73.42 * t)
        + 0.08 * np.sin(2 * np.pi * 110.0 * t)
        + 0.04 * np.sin(2 * np.pi * 146.83 * t) * (0.7 + 0.3 * np.sin(2 * np.pi * 0.35 * t))
    )
    # Swell slightly in climax and fade smoothly at very end
    env = np.ones(N, dtype=np.float32)
    env[:int(0.8 * SR)] = np.linspace(0, 1, int(0.8 * SR))
    env[int(20.0 * SR):int(25.2 * SR)] *= np.linspace(1.0, 1.55, int(5.2 * SR))
    env[int(28.2 * SR):] *= np.linspace(1.0, 0.0, N - int(28.2 * SR))
    music[:, 0] += drone * env * 0.65
    music[:, 1] += drone * env * 0.65

    # 0.0 - 15.0s: sneaky pizzicato D minor / Dorian tabletop groove (128 BPM -> 0.234s eighth notes)
    step = 0.234
    bass_pat = [146.83, 0, 174.61, 0, 220.0, 0, 196.0, 0, 146.83, 0, 164.81, 0, 220.0, 196.0, 174.61, 0]
    hi_pat = [0, 587.33, 0, 659.25, 0, 523.25, 0, 587.33]
    k = 0
    ts = 0.25
    while ts < 14.9:
        bf = bass_pat[k % len(bass_pat)]
        if bf > 0:
            add_stereo(music, synth_pizz(bf, 0.28), ts, gain=0.42, pan=-0.18 if k % 2 == 0 else 0.18)
        hf = hi_pat[k % len(hi_pat)]
        if hf > 0 and ts > 4.2:
            add_stereo(music, synth_pizz(hf, 0.20), ts, gain=0.22, pan=0.35 if k % 4 == 1 else -0.35)
        if k % 4 == 0 and ts > 4.5:
            add_stereo(music, synth_taiko(0.32, 92, 46), ts, gain=0.22, pan=0.0)
        ts += step
        k += 1

    # 15.0 - 20.5s: bright alchemy workshop celesta arpeggio + pulse
    arp = [293.66, 349.23, 440.0, 523.25, 587.33, 659.25, 523.25, 440.0]
    ts = 15.0
    k = 0
    while ts < 20.4:
        add_stereo(music, synth_celesta(arp[k % len(arp)], 0.72), ts, gain=0.28, pan=-0.3 + 0.6 * ((k % 3) / 2.0))
        if k % 4 == 0:
            add_stereo(music, synth_taiko(0.34, 98, 48), ts, gain=0.25, pan=0.0)
        ts += 0.22
        k += 1

    # 20.5 - 25.5s: pounding climax taiko drums + rising fifth tension
    ts = 20.5
    k = 0
    while ts < 25.4:
        intensity = 0.42 + 0.35 * ((ts - 20.5) / 5.0)
        add_stereo(music, synth_taiko(0.45, 118, 40), ts, gain=intensity * 0.62, pan=-0.12 if k % 2 == 0 else 0.12)
        if k % 2 == 1:
            add_stereo(music, synth_pizz(293.66 if k % 4 == 1 else 311.13, 0.22), ts, gain=0.30, pan=0.28)
        ts += 0.25 if ts < 23.0 else 0.18
        k += 1

    # 25.5 - 30.0s: shimmering D-Dorian/Lydian portal finale chord + resonant chime
    chord = [293.66, 440.0, 587.33, 659.25, 739.99, 1174.66]
    for i, f in enumerate(chord):
        add_stereo(music, synth_celesta(f, 3.6), 25.55 + i * 0.08, gain=0.22, pan=-0.5 + i * 0.2)
    add_stereo(music, synth_taiko(1.1, 108, 36), 25.52, gain=0.68, pan=0.0)
    add_stereo(music, synth_celesta(1479.98, 3.2), 26.85, gain=0.16, pan=0.25)
    add_stereo(music, synth_celesta(1174.66, 2.8), 27.6, gain=0.18, pan=-0.2)
    add_stereo(music, synth_taiko(1.3, 96, 34), 28.45, gain=0.44, pan=0.0)

    return music


def main():
    vo_specs = [
        ("vo_1_hook.wav",         1.00, 0.22, 0.0),
        ("vo_2_alchemist.wav",    1.03, 0.16, -0.10),
        ("vo_3_combat.wav",       1.04, 0.18, 0.0),
        ("vo_4_thief.wav",        1.04, 0.14, 0.22),
        ("vo_5_traps_chests.wav", 1.05, 0.16, 0.0),
        ("vo_6_crafting.wav",     1.06, 0.16, 0.0),
        ("vo_7_climax.wav",       1.04, 0.18, 0.0),
        ("vo_8_outro.wav",        1.06, 0.24, 0.0),
    ]

    clips = {}
    for fname, spd, mp, pan in vo_specs:
        y = load_vo(fname, max_pause_s=mp, speed=spd)
        clips[fname] = (y, len(y) / SR, pan)
        print(f"LOADED {fname:22s} dur={len(y)/SR:.2f}s")

    # Schedule non-overlapping VO across exact 30.00s timeline
    desired = [
        ("vo_1_hook.wav",         0.35),
        ("vo_2_alchemist.wav",    4.65),
        ("vo_3_combat.wav",       6.20),
        ("vo_4_thief.wav",        9.85),
        ("vo_5_traps_chests.wav", 11.70),
        ("vo_6_crafting.wav",     15.65),
        ("vo_7_climax.wav",       20.75),
        ("vo_8_outro.wav",        25.35),
    ]

    vo_buf = np.zeros((N, 2), dtype=np.float32)
    vo_env = np.zeros(N, dtype=np.float32)
    schedule = []
    cursor = 0.25
    for fname, target_t in desired:
        y, dur, pan = clips[fname]
        start_t = max(cursor, target_t)
        if start_t + dur > 29.55:
            start_t = max(cursor, 29.55 - dur)
        end_t = start_t + dur
        add_stereo(vo_buf, y, start_t, gain=1.08, pan=pan)
        i0 = int(start_t * SR)
        i1 = min(N, int(end_t * SR))
        vo_env[i0:i1] = 1.0
        schedule.append({"file": fname, "start": round(start_t, 3), "end": round(end_t, 3), "dur": round(dur, 3)})
        cursor = end_t + 0.16
        print(f"SCHED  {fname:22s} [{start_t:5.2f}s -> {end_t:5.2f}s]")

    # Smooth ducking envelope (-8.5 dB => ~0.376 during VO)
    duck_win = int(0.18 * SR)
    smooth_vo = np.convolve(vo_env, np.ones(duck_win, dtype=np.float32) / duck_win, mode="same")
    duck = 1.0 - 0.62 * np.clip(smooth_vo, 0.0, 1.0)

    music = build_music()
    music *= duck[:, None]

    # Synced claymation SFX
    sfx = np.zeros((N, 2), dtype=np.float32)
    # Shot 1: opening spark thump
    add_stereo(sfx, synth_taiko(0.8, 120, 40), 0.05, gain=0.45)
    # Shot 2: cork pop, wall bounce clink, gas whoosh, fire ignite!
    add_stereo(sfx, synth_cork_pop(), 4.58, gain=0.58, pan=-0.2)
    add_stereo(sfx, synth_bounce_clink(), 5.38, gain=0.55, pan=0.25)
    add_stereo(sfx, synth_gas_whoosh(), 6.85, gain=0.42, pan=0.1)
    add_stereo(sfx, synth_explosion(1.1, 0.85), 8.20, gain=0.62, pan=0.15)
    # Shot 3: spike snap, pentagram flare, chest clasp + cascading gold coins
    add_stereo(sfx, synth_spike_snap(), 10.65, gain=0.55, pan=-0.25)
    add_stereo(sfx, synth_pentagram_hum(), 12.15, gain=0.38, pan=0.2)
    add_stereo(sfx, synth_cork_pop(), 13.70, gain=0.45, pan=0.05)
    add_stereo(sfx, synth_coin_cascade(10), 13.85, gain=0.55, pan=0.1)
    # Shot 4: alchemy craft shimmer
    add_stereo(sfx, synth_celesta(880.0, 0.8), 16.4, gain=0.26, pan=-0.25)
    add_stereo(sfx, synth_celesta(1174.66, 0.9), 18.0, gain=0.28, pan=0.25)
    # Shot 5: triple room-collapse Breach detonation!
    add_stereo(sfx, synth_cork_pop(), 20.62, gain=0.55, pan=0.0)
    add_stereo(sfx, synth_explosion(1.5, 1.05), 21.85, gain=0.72, pan=-0.1)
    add_stereo(sfx, synth_explosion(1.3, 0.92), 22.85, gain=0.62, pan=0.25)
    add_stereo(sfx, synth_explosion(1.6, 1.10), 24.05, gain=0.78, pan=0.0)
    add_stereo(sfx, synth_coin_cascade(8), 24.55, gain=0.42, pan=-0.15)

    mix = music * 0.62 + sfx * 0.72 + vo_buf * 0.95
    # Soft peak limiter targeting ~ -1 dBFS
    mix = np.tanh(mix * 1.15) * 0.89

    # Final tiny fade-in / fade-out
    fi = int(0.05 * SR)
    fo = int(0.25 * SR)
    mix[:fi] *= np.linspace(0, 1, fi, dtype=np.float32)[:, None]
    mix[-fo:] *= np.linspace(1, 0, fo, dtype=np.float32)[:, None]

    pcm = np.clip(mix * 32767.0, -32768, 32767).astype(np.int16)
    with wave.open(OUT_WAV, "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())

    timings = {
        "duration": DUR,
        "fps": 24,
        "totalFrames": int(DUR * 24),
        "shots": [
            {"id": "shot_1", "start": 0.0,  "end": 4.5,  "frames": 108, "title": "HAND-SCULPTED CLAY DUNGEON"},
            {"id": "shot_2", "start": 4.5,  "end": 9.5,  "frames": 120, "title": "WALL-BOUNCE • GAS • FRIENDLY FIRE"},
            {"id": "shot_3", "start": 9.5,  "end": 15.0, "frames": 132, "title": "4 TRAPS • LONE THIEF • HOLLOW CHESTS"},
            {"id": "shot_4", "start": 15.0, "end": 20.5, "frames": 132, "title": "WFC FLOORS • 4 3D REAGENTS • 8 RECIPES"},
            {"id": "shot_5", "start": 20.5, "end": 25.5, "frames": 120, "title": "DEMOLISH ENTIRE ROOMS!"},
            {"id": "shot_6", "start": 25.5, "end": 30.0, "frames": 108, "title": "CLAY ALCHEMIST DUNGEON"},
        ],
        "vo": schedule,
    }
    with open(TIMINGS_PATH, "w", encoding="utf-8") as f:
        json.dump(timings, f, indent=2)

    print(f"OK MASTER_MIX={OUT_WAV} size={os.path.getsize(OUT_WAV)} peak={float(np.max(np.abs(mix))):.3f}")


if __name__ == "__main__":
    main()
