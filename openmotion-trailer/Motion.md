# Clay Alchemist Dungeon — 30s Official Trailer (Motion.md)

## Brand Kit
- **Title**: Clay Alchemist Dungeon
- **Tagline**: Sculpt. Brew. Detonate.
- **Format**: 1920×1080, 30 fps, 30.00 s exact (`data-duration="30"`)
- **Engine**: OpenMotion / Hyperframes 0.9.7 + GSAP 3.15.0

## Color Palette
| Token | Hex | Role |
| --- | --- | --- |
| Obsidian Clay | `#120e18` | Base backdrops, letterbox tint, pill scrims |
| Kiln Slate | `#1e1828` | Elevated card & HUD surfaces |
| Sculpted Cream | `#f6e7d0` | Primary typography & crisp highlights |
| Kiln Amber | `#ff942e` | Brand accent, flash transitions, active borders |
| Ember Crimson | `#e8483c` | Breach/hazard accents & shockwave core |
| Toxic Emerald | `#5be37a` | Gas potion & moss reagent accents |
| Aether Violet | `#c66bff` | Pentagram trap, keystone & aether reagent accents |
| Gold Coin | `#ffd15c` | Loot, chest & thief callouts |

## Typography
- **Display**: `'Trebuchet MS', 'Segoe UI', system-ui, sans-serif` (weight 900, uppercase, tight tracking, beveled dark drop shadow)
- **Body / Subtitles**: `'Segoe UI', system-ui, sans-serif` (weight 600–700)
- **Safe Area**: ≥ 80 px horizontal and ≥ 64 px vertical margins on 1920×1080 canvas.

## Shot List & Timing Map
| Scene | Time (s) | Duration (s) | Track 0 Video / Backdrop | Motion Graphics & Callouts | Audio Cue |
| --- | --- | --- | --- | --- | --- |
| `scene1-hook` | 0.0 – 4.5 | 4.5 | `assets/clips/shot_1.mp4` | Animated corner brackets, badge `54 BLENDER CLAY ASSETS`, kinetic headline `HAND-SCULPTED CLAY DUNGEON`, ember motes | VO 1 (0.35–3.81s) |
| `scene2-arsenal` | 4.5 – 9.5 | 5.0 | `assets/clips/shot_2.mp4` | SVG parabolic bounce-arc overlay, 4-Potion HUD strip (`Ember`, `Cluster`, `Breach`, `Gas`), headline `WALL-BOUNCING ALCHEMY` | VO 2–3 (4.65–9.81s) |
| `scene3-threats` | 9.5 – 15.0 | 5.5 | `assets/clips/shot_3.mp4` | Timed hazard chips (`Spikes`, `Flame`, `Goo`, `Pentagram`) → `Lone Goblin Thief` & `Hollow Chests` callouts | VO 4–5 (9.97–15.29s) |
| `scene4-wfc-craft` | 15.0 – 20.5 | 5.5 | Slate clay studio backdrop | `dungeon_floorplan.svg` blueprint sweep, 3-biome carousel (`gameplay_hud.png`, `final_action.png`, `boss_kiln_overseer.png`), 4 real 3D reagent icons (`Sulfur`, `Moss`, `Iron`, `Aether`) + `8 RECIPES` | VO 6 (15.65–19.26s) |
| `scene5-demolition` | 20.5 – 25.5 | 5.0 | `assets/clips/shot_5.mp4` | `SHATTER THE KEYSTONE` → shockwave ring + flash cut at 2.2s → `room_demolition_broken_walls.png` + `Kiln Overseer` cameo + `DEMOLISH ENTIRE ROOMS!` | VO 7 (20.75–24.14s) |
| `scene6-title` | 25.5 – 30.0 | 4.5 | `concept_hero_cast.jpg` Ken Burns | Clay flask emblem, `CLAY ALCHEMIST DUNGEON` beveled title lockup, `SCULPT • BREW • DETONATE`, tech pill bar, ember fade-out | VO 8 (25.35–28.17s) |

## Transitions
- Crisp 0.18–0.24 s amber kiln flash cuts on scene boundaries (`4.5s`, `9.5s`, `15.0s`, `20.5s`, `25.5s`) driven deterministically by `window.__timelines["main"]`.
- Persistent subtle radial cinema vignette and crisp thin top/bottom letterbox framing (36 px) on track 3.

## Audio Mix
- Master soundtrack: `assets/audio/master_mix_30s.m4a` (48 kHz stereo AAC, 256 kbps, exact 30.00 s duration containing all 8 VO takes, D-Dorian procedural claymation score, and synced SFX).
