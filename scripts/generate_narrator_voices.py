"""
Generate consistent Storyteller Narrator voice lines (intro chapters, clean &
blasted epilogues, and preview sample) via the remote Shadow PC VoiceStudio MCP
endpoint into public/audio/voices/narrator/ with manifest.json.

Identity Lock: omits `instruct` so OmniVoice strictly clones the saved profile's
fixed-seed identity sample (`ef957f48`, male, middle-aged, low pitch, british accent).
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
PROFILE_ID = "ef957f48"  # Storyteller Narrator (male, middle-aged, low pitch, british accent)

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "public", "audio", "voices", "narrator")
MANIFEST_PATH = os.path.join(OUT_DIR, "manifest.json")

LINES = [
    {
        "key": "sample",
        "raw": "Welcome back to the terracotta kiln, young alchemist.",
        "spoken": "Welcome back to the terracotta kiln, [pause 180ms] young alchemist.",
        "speed": 0.96,
    },
    # INTRO_BEATS
    {
        "key": "intro_0",
        "raw": "Deep beneath the pottery quarter, Alchemist Barnaby fires his wildest elixirs\u2014until goblin powder-raiders made off with his golden relics.",
        "spoken": "Deep beneath the pottery quarter, [pause 200ms] Alchemist Barnaby fires his wildest elixirs, [pause 250ms] until goblin powder-raiders made off with his golden relics.",
        "speed": 0.96,
    },
    {
        "key": "intro_1",
        "raw": "Hurl Breach Mortars at glowing cracked walls to uncover secret vaults, or shatter a room\u2019s Keystone Pillar to bring the whole chamber crashing down!",
        "spoken": "Hurl [emphasis]Breach Mortars[/emphasis] at glowing cracked walls to uncover secret vaults, [pause 220ms] or shatter a room\u2019s Keystone Pillar to bring the whole chamber crashing down!",
        "speed": 0.97,
    },
    {
        "key": "intro_2",
        "raw": "Slip up to treasure chests and press [F] to pop the brass latch for full loot. Blasting them open spills half the sparkle!",
        "spoken": "Slip up to treasure chests and press F to pop the brass latch for full loot. [pause 240ms] Blasting them open spills half the sparkle!",
        "speed": 0.96,
    },
    {
        "key": "intro_3",
        "raw": "Dodge spike plates, bake goo with Ember, snuff flame vents with Gas [4], break Pentagrams with Ward Kits [6], and catch the Lone Goblin Thief!",
        "spoken": "Dodge spike plates, bake goo with Ember, snuff flame vents with Gas, break Pentagrams with Ward Kits, [pause 200ms] and catch the [emphasis]Lone Goblin Thief![/emphasis]",
        "speed": 0.98,
    },
    # EPILOGUE_BEATS_CLEAN
    {
        "key": "epilogue_clean_0",
        "raw": "With a thunderous clatter of porcelain and brass, Kiln-King Krag\u2019s gilded throne toppled into a sparkling mound of royal shards.",
        "spoken": "With a thunderous clatter of porcelain and brass, [pause 220ms] Kiln-King Krag\u2019s gilded throne toppled into a sparkling mound of royal shards.",
        "speed": 0.95,
    },
    {
        "key": "epilogue_clean_1",
        "raw": "Barnaby lifted his Golden Crucible Relic without a single scorch mark\u2014a triumph of precision alchemy over goblin chaos.",
        "spoken": "Barnaby lifted his Golden Crucible Relic without a single scorch mark, [pause 250ms] a triumph of precision alchemy over goblin chaos.",
        "speed": 0.95,
    },
    {
        "key": "epilogue_clean_2",
        "raw": "Back above ground, the great kilns burned bright again. Yet far below Floor 10, an even hotter Overfired cavern still hums\u2026",
        "spoken": "Back above ground, the great kilns burned bright again. [pause 300ms] [slow]Yet far below Floor ten, an even hotter Overfired cavern still hums.[/slow]",
        "speed": 0.94,
    },
    # EPILOGUE_BEATS_BLASTED
    {
        "key": "epilogue_blasted_0",
        "raw": "Kiln-King Krag\u2019s porcelain mech shattered in a glorious multi-wave detonation that rattled every shelf in the Pottery Quarter.",
        "spoken": "Kiln-King Krag\u2019s porcelain mech shattered in a glorious multi-wave detonation that rattled every shelf in the Pottery Quarter.",
        "speed": 0.97,
    },
    {
        "key": "epilogue_blasted_1",
        "raw": "In the heat of celebration, Barnaby accidentally blasted his own Golden Crucible into forty-seven glittering souvenirs. Mostly intact!",
        "spoken": "In the heat of celebration, Barnaby accidentally blasted his own Golden Crucible into forty-seven glittering souvenirs. [pause 250ms] [emphasis]Mostly intact![/emphasis]",
        "speed": 0.96,
    },
    {
        "key": "epilogue_blasted_2",
        "raw": "The guild voted unanimously to name him Grand Demolitionist\u2014and strictly forbid him from brewing indoors ever again.",
        "spoken": "The guild voted unanimously to name him Grand Demolitionist, [pause 250ms] and strictly forbid him from brewing indoors ever again.",
        "speed": 0.95,
    },
]


def normalize_text(text: str) -> str:
    s = text.lower().strip()
    s = s.replace("\u2019", "'").replace("\u2018", "'").replace("\u201c", '"').replace("\u201d", '"')
    s = s.replace("\u2014", " ").replace("\u2013", " ").replace("\u2026", " ")
    s = re.sub(r"[^a-z0-9\s]", " ", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s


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
                "clientInfo": {"name": "clay-alchemist-narrator-gen", "version": "2.0.0"},
            },
        })
        try:
            self._post({"jsonrpc": "2.0", "method": "notifications/initialized"})
        except Exception:
            pass
        return res

    def generate_speech(self, text: str, speed: float):
        # Omit `instruct` to strictly lock speaker identity to the profile's fixed-seed sample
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
    client = McpClient(BASE_URL, API_KEY)
    client.initialize()

    clips = {}
    by_text = {}
    t0 = time.time()

    for i, item in enumerate(LINES, 1):
        key = item["key"]
        filename = f"{key}.ogg"
        dest_path = os.path.join(OUT_DIR, filename)
        rel_url = f"audio/voices/narrator/{filename}"
        by_text[normalize_text(item["raw"])] = key

        spoken = item.get("spoken", item["raw"])
        speed = item.get("speed", 0.96)
        info = client.generate_speech(spoken, speed)
        size = client.download_audio(info["audio_id"], dest_path)
        clips[key] = {
            "url": rel_url,
            "text": item["raw"],
            "duration_s": round(float(info.get("audio_duration_s", 0)), 2),
        }
        print(
            f"[{i}/{len(LINES)}] {key}: {info.get('audio_duration_s')}s ({size//1024}KB)",
            flush=True,
        )

    with open(MANIFEST_PATH, "w", encoding="utf-8") as f:
        json.dump(
            {"profile": "narrator", "profile_id": PROFILE_ID, "clips": clips, "by_text": by_text},
            f,
            indent=2,
        )

    total_bytes = sum(
        os.path.getsize(os.path.join(OUT_DIR, fn))
        for fn in os.listdir(OUT_DIR)
        if fn.endswith(".ogg")
    )
    print(
        f"DONE! total={len(LINES)} size={total_bytes/1024:.0f}KB elapsed={time.time()-t0:.1f}s",
        flush=True,
    )


if __name__ == "__main__":
    main()
