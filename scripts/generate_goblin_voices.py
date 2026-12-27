"""
Batch-generate consistent, character-matched voice lines for all 5 goblin roles
(goblin grunt, bomber, brute, thief, and Kiln-King Krag) via the remote Shadow PC
VoiceStudio MCP endpoint, saving Ogg/Opus clips and manifest.json under
public/audio/voices/<role>/.

Identity Lock: omits `instruct` so OmniVoice strictly clones each profile's
fixed-seed identity sample, preventing speaker/gender/accent drift. Event
energy and character pacing are controlled via per-event `speed` and inline
VoiceStudio markup (`[emphasis]`, `[slow]`, `[pause]`).

Usage:
    python scripts/generate_goblin_voices.py           # resumable
    python scripts/generate_goblin_voices.py --force   # regenerate all clips
"""
import argparse
import json
import os
import re
import sys
import time
import urllib.request

BASE_URL = os.environ.get("VOICESTUDIO_URL", "https://shadow-0pedk9ic.tailc4d35f.ts.net").rstrip("/")
API_KEY = os.environ.get("OMNIVOICE_API_KEY", "")

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BANTER_JS = os.path.join(ROOT, "src", "game", "banter.js")
VOICES_ROOT = os.path.join(ROOT, "public", "audio", "voices")

# Audition-verified locked voice profiles (no `instruct` passed to generate_speech)
ROLE_SPECS = {
    "goblin": {
        "profile_id": "780bc1c2",  # male, young adult, high pitch, american accent
        "default_speed": 1.08,
        "event_speed": {
            "sample": 1.08,
            "goblin_patrol": 0.98,
            "goblin_spot": 1.12,
            "goblin_panic": 1.18,
        },
        "event_wrap": {
            "goblin_patrol": "slow",
        },
        "sample": "Hey! Keep your boots off our shiny clay pots!",
        "events": ["goblin_spot", "goblin_patrol", "goblin_panic"],
    },
    "bomber": {
        "profile_id": "084d6f21",  # Goblin Bomber v2: male, teenager, high pitch, australian accent
        "default_speed": 1.14,
        "event_speed": {
            "sample": 1.14,
            "goblin_throw": 1.15,
            "goblin_spot": 1.14,
            "goblin_patrol": 1.06,
            "goblin_panic": 1.18,
        },
        "event_wrap": {},
        "sample": "Fuse is lit, fuse is lit — everybody duck!",
        "events": ["goblin_throw", "goblin_spot", "goblin_patrol", "goblin_panic"],
    },
    "brute": {
        "profile_id": "bc25edf4",  # male, middle-aged, very low pitch, russian accent
        "default_speed": 0.88,
        "event_speed": {
            "sample": 0.86,
            "goblin_patrol": 0.84,
            "goblin_spot": 0.90,
            "goblin_panic": 0.95,
            "goblin_throw": 0.90,
        },
        "event_wrap": {
            "goblin_patrol": "slow",
        },
        "sample": "Big keg coming through. Move little hat-man.",
        "events": ["goblin_spot", "goblin_patrol", "goblin_panic", "goblin_throw"],
    },
    "thief": {
        "profile_id": "c6bb7cb5",  # male, young adult, moderate pitch, whisper, british accent
        "default_speed": 1.06,
        "event_speed": {
            "sample": 1.06,
            "thief_steal": 1.06,
            "thief_flee": 1.08,
        },
        "event_wrap": {},
        "sample": "Dropped a coin? Shame if someone pocketed it!",
        "events": ["thief_steal", "thief_flee"],
    },
    "king": {
        "profile_id": "ed3b6c91",  # Kiln-King Krag (Very Low British): male, middle-aged, very low pitch, british accent
        "default_speed": 0.94,
        "event_speed": {
            "sample": 0.93,
            "king_spot": 0.92,
            "king_keystone_crack": 0.95,
            "king_phase2": 0.94,
            "king_backdraft": 0.96,
            "king_phase3": 0.98,
        },
        "event_wrap": {},
        "sample": "Bow before Kiln-King Krag! Your golden teapot is MY throne now!",
        "events": ["king_spot", "king_keystone_crack", "king_phase2", "king_backdraft", "king_phase3"],
    },
}

# Normalize ALL-CAPS shouts and tricky words so OmniVoice never misreads them
PHRASE_FIXES = [
    ("GAAH!", "[emphasis]Gah![/emphasis]"),
    ("ENOUGH!", "[emphasis]Enough![/emphasis] [pause 200ms]"),
    ("SCATTER!", "[emphasis]Scatter![/emphasis]"),
    ("INTRUDER!", "[emphasis]Intruder![/emphasis]"),
    ("MELTDOWN MODE!", "[emphasis]Meltdown mode![/emphasis]"),
    ("MY ROYAL GLAZE!", "[emphasis]My royal glaze![/emphasis]"),
    ("MY CROWN IS SINGED!", "[emphasis]My crown is singed![/emphasis]"),
    ("STOP ", "[emphasis]Stop[/emphasis] "),
    ("VOID!", "[emphasis]void![/emphasis]"),
    ("WHO dares", "[emphasis]Who[/emphasis] dares"),
    ("MY throne", "[emphasis]my[/emphasis] throne"),
    ("BIG flask", "[emphasis]big[/emphasis] flask"),
    ("RUN!", "[emphasis]Run![/emphasis]"),
    ("Yoink!", "[emphasis]Yoink![/emphasis]"),
    ("Cha-ching!", "[emphasis]Cha-ching![/emphasis]"),
    ("Catch this,", "[emphasis]Catch this,[/emphasis]"),
    ("Bombs away,", "[emphasis]Bombs away,[/emphasis]"),
    ("heh-heh!", "heh heh!"),
    ("Hehe,", "Hehe,"),
    (" — ", " [pause 180ms] "),
    ("—", ", "),
]


def prepare_spoken_text(raw: str, wrap: str = "") -> str:
    s = raw
    for old, new in PHRASE_FIXES:
        s = s.replace(old, new)
    if wrap == "slow":
        s = f"[slow]{s}[/slow]"
    elif wrap == "fast":
        s = f"[fast]{s}[/fast]"
    return s


def normalize_text(text: str) -> str:
    s = text.lower().strip()
    s = s.replace("\u2019", "'").replace("\u2018", "'").replace("\u201c", '"').replace("\u201d", '"')
    s = s.replace("\u2014", " ").replace("\u2013", " ").replace("\u2026", " ")
    s = re.sub(r"[^a-z0-9\s]", " ", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s


def parse_banter_bank():
    with open(BANTER_JS, "r", encoding="utf-8") as f:
        src = f.read()
    bank_m = re.search(r"const BANTER_BANK = \{(.*?)\n\};", src, re.S)
    bank_body = bank_m.group(1)
    out = {}
    for block_m in re.finditer(r"(\w+)\s*:\s*\[(.*?)\],", bank_body, re.S):
        ev = block_m.group(1)
        lines = [
            line.replace("\\'", "'").replace('\\"', '"')
            for line in re.findall(r"'((?:\\.|[^'\\])*)'", block_m.group(2))
        ]
        out[ev] = lines
    return out


class McpClient:
    def __init__(self, base_url: str, api_key: str):
        self.mcp_url = f"{base_url}/mcp/"
        self.base_url = base_url
        self.api_key = api_key
        self.session_id = None
        self._id = 0

    def _post(self, payload: dict):
        self._id += 1
        data = json.dumps(payload).encode("utf-8")
        headers = {
            "Content-Type": "application/json",
            "Accept": "application/json, text/event-stream",
        }
        if self.api_key:
            headers["Authorization"] = f"Bearer {self.api_key}"
        if self.session_id:
            headers["Mcp-Session-Id"] = self.session_id

        req = urllib.request.Request(self.mcp_url, data=data, headers=headers, method="POST")
        with urllib.request.urlopen(req, timeout=120) as resp:
            sid = resp.headers.get("Mcp-Session-Id") or resp.headers.get("mcp-session-id")
            if sid:
                self.session_id = sid
            body = resp.read().decode("utf-8", errors="ignore")
            ctype = resp.headers.get("Content-Type", "")
            if "text/event-stream" in ctype or body.startswith("event:") or body.startswith("data:"):
                last_obj = None
                for line in body.splitlines():
                    if line.startswith("data:"):
                        chunk = line[5:].strip()
                        if chunk:
                            try:
                                last_obj = json.loads(chunk)
                            except Exception:
                                pass
                return last_obj
            return json.loads(body) if body.strip() else {}

    def initialize(self):
        res = self._post({
            "jsonrpc": "2.0",
            "id": 1,
            "method": "initialize",
            "params": {
                "protocolVersion": "2025-03-26",
                "capabilities": {},
                "clientInfo": {"name": "clay-alchemist-goblin-gen", "version": "2.0.0"},
            },
        })
        try:
            self._post({"jsonrpc": "2.0", "method": "notifications/initialized"})
        except Exception:
            pass
        return res

    def generate_speech(self, profile_id: str, text: str, speed: float):
        # Omit `instruct` to strictly lock speaker identity to the profile's fixed-seed sample
        res = self._post({
            "jsonrpc": "2.0",
            "id": self._id + 1,
            "method": "tools/call",
            "params": {
                "name": "generate_speech",
                "arguments": {
                    "text": text,
                    "profile_id": profile_id,
                    "language": "en",
                    "speed": speed,
                    "steps": 24,
                    "format": "ogg",
                    "trim_engine_silence": True,
                },
            },
        })
        content = res.get("result", {}).get("content", [])
        if not content:
            raise RuntimeError(f"Empty MCP tool response: {res}")
        return json.loads(content[0]["text"])

    def download_audio(self, audio_id: str, dest_path: str):
        url = f"{self.base_url}/audio/{audio_id}.ogg"
        headers = {}
        if self.api_key:
            headers["Authorization"] = f"Bearer {self.api_key}"
        req = urllib.request.Request(url, headers=headers)
        with urllib.request.urlopen(req, timeout=60) as resp:
            blob = resp.read()
        if len(blob) < 400:
            raise RuntimeError(f"Downloaded audio too small ({len(blob)} bytes)")
        with open(dest_path, "wb") as f:
            f.write(blob)
        return len(blob)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--force", action="store_true", help="Regenerate existing clips")
    parser.add_argument("--role", type=str, default=None, help="Only regenerate one role")
    args = parser.parse_args()

    bank = parse_banter_bank()
    client = McpClient(BASE_URL, API_KEY)
    client.initialize()

    roles = {args.role: ROLE_SPECS[args.role]} if args.role else ROLE_SPECS
    total_items = sum(
        1 + sum(len(bank.get(ev, [])) for ev in spec["events"])
        for spec in roles.values()
    )
    print(f"Generating {total_items} goblin voice lines across {len(roles)} roles (force={args.force}).", flush=True)

    done = 0
    generated = 0
    skipped = 0
    failed = 0
    total_bytes = 0
    t0 = time.time()

    for role, spec in roles.items():
        out_dir = os.path.join(VOICES_ROOT, role)
        os.makedirs(out_dir, exist_ok=True)
        manifest_path = os.path.join(out_dir, "manifest.json")

        existing_clips = {}
        if not args.force and os.path.exists(manifest_path):
            try:
                with open(manifest_path, "r", encoding="utf-8") as f:
                    existing_clips = json.load(f).get("clips", {})
            except Exception:
                existing_clips = {}

        items = [{"key": "sample", "event": "sample", "index": 0, "raw": spec["sample"]}]
        for ev in spec["events"]:
            for idx, line in enumerate(bank.get(ev, [])):
                items.append({"key": f"{ev}_{idx}", "event": ev, "index": idx, "raw": line})

        clips = dict(existing_clips)
        by_text = {}

        for item in items:
            done += 1
            key = item["key"]
            filename = f"{key}.ogg"
            dest_path = os.path.join(out_dir, filename)
            rel_url = f"audio/voices/{role}/{filename}"
            by_text[normalize_text(item["raw"])] = key

            if not args.force and os.path.exists(dest_path) and os.path.getsize(dest_path) > 400:
                if key not in clips:
                    clips[key] = {"url": rel_url, "event": item["event"], "index": item["index"], "text": item["raw"]}
                skipped += 1
                continue

            speed = spec["event_speed"].get(item["event"], spec["default_speed"])
            wrap = spec["event_wrap"].get(item["event"], "")
            spoken = prepare_spoken_text(item["raw"], wrap)

            ok = False
            for attempt in range(2):
                try:
                    info = client.generate_speech(spec["profile_id"], spoken, speed)
                    size = client.download_audio(info["audio_id"], dest_path)
                    clips[key] = {
                        "url": rel_url,
                        "event": item["event"],
                        "index": item["index"],
                        "text": item["raw"],
                        "duration_s": round(float(info.get("audio_duration_s", 0)), 2),
                    }
                    generated += 1
                    ok = True
                    if generated % 10 == 0 or generated == 1 or done == total_items:
                        print(
                            f"[{done}/{total_items}] role={role} key={key} "
                            f"({info.get('audio_duration_s')}s, {size//1024}KB) elapsed={time.time()-t0:.1f}s",
                            flush=True,
                        )
                    break
                except Exception as e:
                    print(f"[WARN] {role}/{key} attempt {attempt+1} failed: {e}", flush=True)
                    time.sleep(1.5)
                    try:
                        client.initialize()
                    except Exception:
                        pass
            if not ok:
                failed += 1

        with open(manifest_path, "w", encoding="utf-8") as f:
            json.dump(
                {"profile": role, "profile_id": spec["profile_id"], "clips": clips, "by_text": by_text},
                f,
                indent=2,
            )

        role_bytes = sum(
            os.path.getsize(os.path.join(out_dir, fn))
            for fn in os.listdir(out_dir)
            if fn.endswith(".ogg")
        )
        total_bytes += role_bytes
        print(f"Finished role={role}: {len(clips)} clips ({role_bytes/1024:.0f} KB)", flush=True)

    print(
        f"DONE! total={total_items} generated={generated} skipped={skipped} failed={failed} "
        f"size={total_bytes/1024/1024:.2f}MB elapsed={time.time()-t0:.1f}s",
        flush=True,
    )
    if failed > 0:
        sys.exit(1)


if __name__ == "__main__":
    main()
