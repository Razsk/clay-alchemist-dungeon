"""
Batch-generate Barnaby (the old quirky Clay Alchemist protagonist) voice lines
via the remote Shadow PC VoiceStudio MCP endpoint and download Ogg/Opus clips
into public/audio/voices/alchemist/ along with manifest.json.

Identity Lock: omits `instruct` so OmniVoice strictly clones Barnaby's saved
fixed-seed identity sample (`7f787816`, male, elderly, low pitch, british accent).
Event context & personality pacing are expressed via per-event `speed`, inline
markup (`[emphasis]`, `[slow]`, `[pause]`), and TTS text normalization.

Usage:
    python scripts/generate_protagonist_voices.py           # resumable
    python scripts/generate_protagonist_voices.py --force   # regenerate all clips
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
PROFILE_ID = "7f787816"  # Barnaby Audition A (male, elderly, low pitch, british accent)

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BANTER_JS = os.path.join(ROOT, "src", "game", "banter.js")
OUT_DIR = os.path.join(ROOT, "public", "audio", "voices", "alchemist")
MANIFEST_PATH = os.path.join(OUT_DIR, "manifest.json")

# Context-aware per-event speed (keeps elderly British charm while matching urgency)
EVENT_SPEED = {
    "sample": 0.98,
    "floor_start": 0.99,
    "wall_breach": 1.02,
    "room_demo": 1.04,
    "chest_clean": 0.95,
    "chest_blast": 0.99,
    "heal_drink": 0.94,
    "heal_pocket": 0.97,
    "trap_hit": 1.07,
    "thief_killed": 1.02,
    "multi_kill": 1.04,
    "friendly_fire": 1.06,
    "pentagram_root": 1.03,
    "gas_cloud": 0.97,
    "gas_ignite": 1.05,
    "alchemy_craft": 0.99,
    "trap_disarm": 0.98,
    "wall_bounce": 1.02,
    "portal_near": 0.92,
    "boss_spot": 1.04,
    "boss_defeated": 1.02,
    "special_kiln_temper": 0.97,
    "special_kiln_ignite": 1.04,
    "special_well_bless": 0.98,
    "special_well_curse": 1.03,
    "special_armory_clean": 0.96,
    "special_armory_blast": 1.04,
    "special_greenhouse_harvest": 0.96,
    "special_greenhouse_scorch": 1.01,
    "special_clockwork_jam": 1.00,
    "special_clockwork_relic": 0.98,
    "special_casino_win": 1.04,
    "special_casino_lose": 1.02,
    "special_orrery_harmonize": 0.99,
    "special_orrery_pulse": 1.05,
    "special_floodgate_drain": 1.00,
    "special_floodgate_flood": 1.02,
    "floor10_start": 0.96,
    "king_glaze_hint": 1.03,
    "king_defeated": 1.01,
    "relic_clean": 0.97,
    "relic_blasted": 1.04,
    "endless_start": 0.99,
}

SLOW_EVENTS = {"portal_near", "heal_drink"}

# Normalize ALL-CAPS shouts, UI brackets, and dynamic placeholders
PHRASE_FIXES = [
    ("Floor {floor}!", "Another floor!"),
    ("Overfired Floor {floor}!", "Overfired floor!"),
    ("on Floor {floor}?", "down here?"),
    ("{floor}", "next"),
    ("with Breach [3]!", "with a Breach flask!"),
    ("press [F] to claim", "press F to claim"),
    ("NO blasting!", "[emphasis]no[/emphasis] blasting!"),
    ("YOWCH!", "[emphasis]Yowch![/emphasis]"),
    ("HOT BOOTS!", "[emphasis]hot boots![/emphasis]"),
    ("WHOOSH!", "[emphasis]Whoosh![/emphasis]"),
    ("WHOA!", "[emphasis]Whoa![/emphasis]"),
    ("WHOA ", "[emphasis]Whoa[/emphasis] "),
    ("FOOOM!", "[emphasis]Foom![/emphasis]"),
    ("BLAST!", "[emphasis]Blast![/emphasis]"),
    ("FURTHER", "[emphasis]further[/emphasis]"),
    ("KA-BLAM!", "[emphasis]Ka-blam![/emphasis]"),
    ("CLUNK!", "[emphasis]Clunk![/emphasis]"),
    ("JACKPOT!", "[emphasis]Jackpot![/emphasis]"),
    ("CHIME!", "[emphasis]Chime![/emphasis]"),
    ("ZAP!", "[emphasis]Zap![/emphasis]"),
    ("GLUG-GLUG!", "[emphasis]Glug-glug![/emphasis]"),
    ("KILN COOLED!", "[emphasis]Kiln cooled![/emphasis]"),
    ("CROWN TOPPLED!", "[emphasis]Crown toppled![/emphasis]"),
    ("NOT A SINGLE SCRATCH!", "[emphasis]Not a single scratch![/emphasis]"),
    ("WAIT ", "[emphasis]Wait[/emphasis] "),
    ("VAPORIZED", "[emphasis]vaporized[/emphasis]"),
    ("THAT is", "[emphasis]that[/emphasis] is"),
    ("NOT mix!", "[emphasis]not[/emphasis] mix!"),
    ("AND spare", "[emphasis]and[/emphasis] spare"),
    ("Floor 10", "Floor ten"),
    (" = ", " means "),
    (" — ", " [pause 180ms] "),
    ("—", ", "),
]


def normalize_text(text: str) -> str:
    s = text.lower().strip()
    s = s.replace("\u2019", "'").replace("\u2018", "'").replace("\u201c", '"').replace("\u201d", '"')
    s = s.replace("\u2014", " ").replace("\u2013", " ").replace("\u2026", " ")
    s = re.sub(r"[^a-z0-9\s]", " ", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s


def prepare_tts_text(raw: str, event: str) -> str:
    s = raw
    for old, new in PHRASE_FIXES:
        s = s.replace(old, new)
    if event in SLOW_EVENTS:
        s = f"[slow]{s}[/slow]"
    return s


def parse_alchemist_lines():
    with open(BANTER_JS, "r", encoding="utf-8") as f:
        src = f.read()

    themes_m = re.search(r"const EVENT_THEMES = \{(.*?)\};", src, re.S)
    alchemist_events = set()
    for m in re.finditer(r"(\w+)\s*:\s*'(\w+)'", themes_m.group(1)):
        if m.group(2) == "alchemist":
            alchemist_events.add(m.group(1))

    bank_m = re.search(r"const BANTER_BANK = \{(.*?)\n\};", src, re.S)
    bank_body = bank_m.group(1)

    items = [
        {
            "key": "sample",
            "event": "sample",
            "index": 0,
            "raw": "Careful with that breach flask \u2014 freshly brewed and very opinionated!",
        }
    ]

    for block_m in re.finditer(r"(\w+)\s*:\s*\[(.*?)\],", bank_body, re.S):
        ev = block_m.group(1)
        if ev not in alchemist_events:
            continue
        arr_body = block_m.group(2)
        lines = re.findall(r"'((?:\\.|[^'\\])*)'", arr_body)
        for idx, line in enumerate(lines):
            unescaped = line.replace("\\'", "'").replace('\\"', '"')
            items.append({
                "key": f"{ev}_{idx}",
                "event": ev,
                "index": idx,
                "raw": unescaped,
            })
    return items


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
                "clientInfo": {"name": "clay-alchemist-voice-gen", "version": "2.0.0"},
            },
        })
        try:
            self._post({"jsonrpc": "2.0", "method": "notifications/initialized"})
        except Exception:
            pass
        return res

    def generate_speech(self, text: str, speed: float):
        # Omit `instruct` to strictly lock speaker identity to Barnaby's fixed-seed sample
        res = self._post({
            "jsonrpc": "2.0",
            "id": self._id + 1,
            "method": "tools/call",
            "params": {
                "name": "generate_speech",
                "arguments": {
                    "text": text,
                    "profile_id": PROFILE_ID,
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
        if len(blob) < 500:
            raise RuntimeError(f"Downloaded audio too small ({len(blob)} bytes)")
        with open(dest_path, "wb") as f:
            f.write(blob)
        return len(blob)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--force", action="store_true", help="Regenerate existing clips")
    args = parser.parse_args()

    os.makedirs(OUT_DIR, exist_ok=True)
    items = parse_alchemist_lines()
    print(f"Found {len(items)} protagonist (alchemist) voice lines (force={args.force}).", flush=True)

    existing_clips = {}
    if not args.force and os.path.exists(MANIFEST_PATH):
        try:
            with open(MANIFEST_PATH, "r", encoding="utf-8") as f:
                existing_clips = json.load(f).get("clips", {})
        except Exception:
            existing_clips = {}

    client = McpClient(BASE_URL, API_KEY)
    client.initialize()

    clips = dict(existing_clips)
    by_text = {}
    generated = 0
    skipped = 0
    failed = 0
    t0 = time.time()

    for i, item in enumerate(items, 1):
        key = item["key"]
        filename = f"{key}.ogg"
        dest_path = os.path.join(OUT_DIR, filename)
        rel_url = f"audio/voices/alchemist/{filename}"
        norm = normalize_text(item["raw"])
        by_text[norm] = key

        if not args.force and os.path.exists(dest_path) and os.path.getsize(dest_path) > 500:
            if key not in clips:
                clips[key] = {"url": rel_url, "event": item["event"], "index": item["index"], "text": item["raw"]}
            skipped += 1
            continue

        spoken = prepare_tts_text(item["raw"], item["event"])
        speed = EVENT_SPEED.get(item["event"], 0.98)

        ok = False
        for attempt in range(2):
            try:
                info = client.generate_speech(spoken, speed)
                audio_id = info["audio_id"]
                size = client.download_audio(audio_id, dest_path)
                clips[key] = {
                    "url": rel_url,
                    "event": item["event"],
                    "index": item["index"],
                    "text": item["raw"],
                    "duration_s": round(float(info.get("audio_duration_s", 0)), 2),
                }
                generated += 1
                ok = True
                if generated % 10 == 0 or generated == 1 or i == len(items):
                    elapsed = time.time() - t0
                    print(
                        f"[{i}/{len(items)}] generated={generated} skipped={skipped} "
                        f"last={key} ({info.get('audio_duration_s')}s, {size//1024}KB) elapsed={elapsed:.1f}s",
                        flush=True,
                    )
                break
            except Exception as e:
                print(f"[WARN] {key} attempt {attempt+1} failed: {e}", flush=True)
                time.sleep(1.5)
                try:
                    client.initialize()
                except Exception:
                    pass
        if not ok:
            failed += 1

        if generated % 15 == 0 and generated > 0:
            with open(MANIFEST_PATH, "w", encoding="utf-8") as f:
                json.dump(
                    {"profile": "alchemist", "profile_id": PROFILE_ID, "clips": clips, "by_text": by_text},
                    f,
                    indent=2,
                )

    with open(MANIFEST_PATH, "w", encoding="utf-8") as f:
        json.dump(
            {"profile": "alchemist", "profile_id": PROFILE_ID, "clips": clips, "by_text": by_text},
            f,
            indent=2,
        )

    total_bytes = sum(
        os.path.getsize(os.path.join(OUT_DIR, fn))
        for fn in os.listdir(OUT_DIR)
        if fn.endswith(".ogg")
    )
    print(
        f"DONE! total={len(items)} generated={generated} skipped={skipped} failed={failed} "
        f"size={total_bytes/1024/1024:.2f}MB elapsed={time.time()-t0:.1f}s",
        flush=True,
    )
    if failed > 0:
        sys.exit(1)


if __name__ == "__main__":
    main()
