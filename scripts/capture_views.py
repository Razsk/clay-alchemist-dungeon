#!/usr/bin/env python3
"""
Headless Playwright screenshot capture script for Clay Alchemist Dungeon.
Uses SwiftShader WebGL2 in headless Chrome.
ALWAYS calls setCleanMode(true) BEFORE capturing clean shots for Nano Banana targets & Critic views.
Usage: python3 scripts/capture_views.py <out_dir> [prefix] [mode]
  mode = 'round' (overview, closeup, action, lowangle, room_blast)
         'critic' (diag_1_overview, diag_2_closeup, diag_3_lowangle, diag_4_wireframe)
"""
import os
import sys
import time
from playwright.sync_api import sync_playwright

URL = "http://127.0.0.1:4173/"


def wait_frames(page, n=6):
    page.evaluate(f"""() => new Promise(resolve => {{
        let c = 0;
        const step = () => {{ if (++c >= {n}) resolve(); else requestAnimationFrame(step); }};
        requestAnimationFrame(step);
    }})""")


def main():
    out_dir = sys.argv[1]
    prefix = sys.argv[2] if len(sys.argv) > 2 else "r1"
    mode = sys.argv[3] if len(sys.argv) > 3 else "round"
    os.makedirs(out_dir, exist_ok=True)

    console_errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(
            executable_path="/usr/bin/google-chrome",
            headless=True,
            args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"],
        )
        page = browser.new_page(viewport={"width": 1280, "height": 720})
        page.on("pageerror", lambda err: console_errors.append(f"PAGEERROR: {err}"))
        page.on("console", lambda msg: console_errors.append(f"CONSOLE_{msg.type}: {msg.text}") if msg.type == "error" else None)

        page.goto(URL, wait_until="domcontentloaded", timeout=30000)
        page.wait_for_function("() => window.__GAME_DEBUG__ && window.__GAME_DEBUG__.getState().loadedModels >= 34", timeout=30000)
        page.evaluate("() => { window.__GAME_DEBUG__.startGame(); }")

        if mode == "round":
            page.evaluate("() => { window.__GAME_DEBUG__.setCleanMode(false); window.__GAME_DEBUG__.setCameraPreset('gameplay'); }")
            wait_frames(page, 2)
            hud_path = os.path.join(out_dir, f"{prefix}_gameplay_hud.png")
            page.screenshot(path=hud_path)
            print("SAVED", hud_path, flush=True)

        page.evaluate("() => { window.__GAME_DEBUG__.setCleanMode(true); }")
        wait_frames(page, 2)

        if mode == "critic":
            shots = [
                ("diag_1_overview.png", "overview", None, False),
                ("diag_2_closeup.png", "closeup", None, False),
                ("diag_3_lowangle.png", "lowangle", None, False),
                ("diag_4_wireframe.png", "overview", None, True),
            ]
        else:
            shots = [
                (f"{prefix}_overview.png", "overview", None, False),
                (f"{prefix}_closeup.png", "closeup", None, False),
                (f"{prefix}_lowangle.png", "lowangle", None, False),
                (f"{prefix}_action.png", "action", "explode", False),
                (f"{prefix}_room_blast.png", "room_blast", "room", False),
            ]

        for fname, preset, action, wire in shots:
            if action == "explode":
                page.evaluate("() => window.__GAME_DEBUG__.triggerShowcaseExplosion()")
            elif action == "room":
                page.evaluate("() => window.__GAME_DEBUG__.triggerRoomCollapse(3)")
            page.evaluate(f"() => {{ window.__GAME_DEBUG__.setWireframe({str(wire).lower()}); window.__GAME_DEBUG__.setCameraPreset('{preset}'); }}")
            wait_frames(page, 1 if wire else 2)
            path = os.path.join(out_dir, fname)
            page.screenshot(path=path, timeout=60000)
            print("SAVED", path, flush=True)

        browser.close()

    if console_errors:
        print("ERRORS:")
        for e in console_errors:
            print(" ", e)
    else:
        print("CONSOLE_ERRORS=0")


if __name__ == "__main__":
    main()
