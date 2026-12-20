# Clay Alchemist Dungeon

[![License: MIT](https://img.shields.io/badge/License-MIT-amber.svg)](./LICENSE)
[![Three.js](https://img.shields.io/badge/Three.js-0.170-black?logo=three.js)](https://threejs.org/)
[![Vite](https://img.shields.io/badge/Vite-6.x-646CFF?logo=vite&logoColor=white)](https://vite.dev/)
[![Blender](https://img.shields.io/badge/Blender-5.2%20LTS-F5792A?logo=blender&logoColor=white)](https://www.blender.org/)

A 3D **stop-motion claymation twin-stick dungeon crawler** built with **Three.js**, **Vite**, and **Blender 5.2 LTS**. Lob wall-bouncing alchemical flasks, breach secret vaults, disarm ancient kiln traps, outwit the Lone Goblin Thief, demolish entire volatile rooms into crumbling ruins, and face the **Kiln Overseer** every 3rd floor!

![Clay Alchemist Dungeon live gameplay HUD](docs/screenshots/gameplay_hud.png)

> 🎬 **Watch the 30-second animated trailer:** run the dev server and open `/trailer.html`, or play [`public/trailer.mp4`](./public/trailer.mp4) directly.

---

## Features

- **77 Hand-Sculpted Stop-Motion Clay Assets (`.glb`)** — Procedurally generated in Blender with beveled thumbprint clay PBR textures, grounded at `y = 0`, audited via `scripts/audit_glbs.py`, including authentic 2-course foreground half-walls (`wall_half.glb`), sculpted subterranean void caps (`void_cap.glb`), jagged demolished-room ruin walls (`wall_broken_a/b/corner.glb`), hollow animated treasure chests, 4 crafting reagents, 4 trap archetypes, **23 unique special-room centerpiece props**, and the hulking **Kiln Overseer** boss (`boss_kiln_golem.glb`).
- **8 Unique Special Rooms (1 Per Floor)** — Every WFC floor spawns **one unique special room** drawn from a non-repeating shuffled bag (marked with a golden star `★` on the minimap once discovered, or previewed with `?special=<id>`): **The Master Kiln**, **The Wishing Well**, **The Goblin Armory**, **The Apothecary Greenhouse**, **Clockwork Pendulum Chamber**, **Goblin Casino**, **The Shattered Orrery**, and **The Sunken Floodgate**.
- **True Seeded Wave Function Collapse (WFC) Dungeons** — Every floor generates a connected 30×20 diorama with AC-3 constraint propagation, BFS reachability validation, secret breach vaults, volatile keystone chambers, and incrementing per-floor seeds (`kiln-2410 → kiln-2411`).
- **3 Rotating Floor Biomes & Mini-Boss** — Progress through **Terracotta Cellars**, **Sulfur Kilns**, and **Obsidian Vault**; every 3rd floor spawns the **Kiln Overseer** with telegraphed ember-slam attacks and rich loot drops.
- **4 Wall-Bouncing Alchemical Potions + Friendly Fire** — Reflected parabolic aim arcs bounce flasks off tall masonry while lobbing cleanly over low cover (`sarcophagus`, `brazier`, indestructible `alchemy_table`). Click the **middle mouse button** (without scrolling) for **Bouncing Mode**, where flasks hop and ricochet off walls indefinitely until striking a goblin, the alchemist, an urn, or a chest. Each potion has its own cooldown, pickup charge bypass, tactical pros/cons, and real friendly-fire risk:
  - **Ember (`1`)** — Fast fiery blast; crusts Goo traps, ignites powder kegs & Gas clouds.
  - **Cluster (`2`)** — Splits into bouncing bomblets; disrupts Pentagram rune circles.
  - **Breach (`3`)** — Heavy demolition charge; cracks secret walls, Keystones, Spikes & Pentagrams.
  - **Gas (`4`)** — Lingering toxic slowing fog; smothers Flame vents and chain-ignites with fire.
- **Full Room Demolition with Broken-Wall Ruins** — Shattering a volatile **Keystone Pillar** collapses the entire chamber, blasting floor slabs into glowing cracked masonry and replacing perimeter walls with permanent charred broken-wall ruins.
- **4 Trap Archetypes & Crafting** — Dodge or counter **Spikes**, **Flame Vents**, **Goo Basins**, and **Pentagram Root Traps** (5-second root — you can still aim, throw, heal, and ward!). Collect **Sulfur**, **Glow-Moss**, **Iron Scrap**, and **Aether Shards** to craft across **8 recipes** (including Trap Ward Kits `[6]`, Healing Elixirs `[5]`, Kiln Overcharge, and Gold Transmutation) at **Alchemy Stations** featuring a live 3D turntable preview.
- **Smart Goblin Cast & Dynamic Audio** — Patrolling grunts, bombers, and brutes steer around obstacles with `_steerWalkable()`, while a roaming **Lone Goblin Thief** steals loose gold into a growing sack and drops everything when defeated. Five distinct male voice profiles power character banter alongside a procedural D-Dorian exploration underscore, portal-room theme, active-trap pizzicato tension cues, and 12-fps stop-motion animation.
- **Player-Friendly UX** — Fog-of-War minimap (`[M]`) with portal compass needle, auto-pausing modals, `Space • Dash` cooldown indicator, floating damaged-entity/boss HP bars, damage vignette (crimson vs. orange friendly-fire flash), skippable voiced intro, and `localStorage` persistence for settings and personal bests.

---

## Screenshots

| Kiln Overseer Boss (Obsidian Vault, Floor 3) | Full Room Demolition & Broken-Wall Ruins |
| :---: | :---: |
| ![Kiln Overseer boss in Obsidian Vault](docs/screenshots/boss_kiln_overseer.png) | ![Demolished room with broken wall ruins](docs/screenshots/room_demolition_broken_walls.png) |

### Special Rooms Gallery (1 Unique Room Per Floor)

| The Master Kiln (`?special=master_kiln`) | The Wishing Well (`?special=wishing_well`) |
| :---: | :---: |
| ![The Master Kiln](docs/screenshots/special_master_kiln.png) | ![The Wishing Well](docs/screenshots/special_wishing_well.png) |
| **The Goblin Armory** (`?special=goblin_armory`) | **The Apothecary Greenhouse** (`?special=apothecary_greenhouse`) |
| ![The Goblin Armory](docs/screenshots/special_goblin_armory.png) | ![The Apothecary Greenhouse](docs/screenshots/special_apothecary_greenhouse.png) |
| **Clockwork Pendulum Chamber** (`?special=clockwork_chamber`) | **Goblin Casino** (`?special=goblin_casino`) |
| ![Clockwork Pendulum Chamber](docs/screenshots/special_clockwork_chamber.png) | ![Goblin Casino](docs/screenshots/special_goblin_casino.png) |
| **The Shattered Orrery** (`?special=shattered_orrery`) | **The Sunken Floodgate** (`?special=sunken_floodgate`) |
| ![The Shattered Orrery](docs/screenshots/special_shattered_orrery.png) | ![The Sunken Floodgate](docs/screenshots/special_sunken_floodgate.png) |

---

## Controls

| Action | Keyboard & Mouse | Gamepad (Xbox / PS) |
| --- | --- | --- |
| Move (camera-relative) | `W` `A` `S` `D` | Left Stick |
| Aim Potion & Distance | Mouse, or Arrow Keys | Right Stick |
| Throw Potion (Active Mode) | Left Click (or Arrows auto-throw) | `RT` / `R2` (holdable in Lob mode) |
| Quick-Throw Alternate Mode (Bouncing / Lob) | Middle Click (without scrolling) | `LT` / `L2` |
| Toggle Throw Mode (`Lob` ↔ `Bounce`) | Click HUD Throw Mode pill | `B` / `○` |
| Switch Potion (`Ember` / `Cluster` / `Breach` / `Gas`) | `1`–`4`, Mouse Wheel, or `Tab` | `D-Pad ◀` / `▶` or `Y` / `△` |
| Drink Pocketed Healing Elixir | `5` | `D-Pad ▲` |
| Deploy Trap Ward Kit | `6` | `D-Pad ▼` |
| Clean Open Chest / Alchemy Station / Disarm Trap | `F` or Left Click (when close & hovering) | `X` / `□` |
| Clay Roll Dash | `Space` / `Shift` | `A` / `✕` |
| Rotate Camera / Reset (45° default) | `Q` / `E`, Right/Middle Drag, `R` | `LB` / `RB` (`L1` / `R1`) • `R3` reset |
| Toggle Minimap | `M` | `L3` |
| Field Guide & Recipes | `H` / `?` | `View` / `Back` (`LB`/`RB` switch tabs) |
| Pause / Settings / Menus | `Esc` / `P` | `Menu` / `Start` • `D-Pad`/`L-Stick` move, `A` confirm, `B` back, `R-Stick` scroll |

---

## Quick Start

Requires **Node.js 18+** (or use the prebuilt `dist/` launchers `PLAY_WINDOWS.bat` / `./play_mac_linux.sh` after running `npm run build`).

```bash
git clone https://github.com/Razsk/clay-alchemist-dungeon.git
cd clay-alchemist-dungeon
npm install
npm run dev
```

Open **http://127.0.0.1:4173/** in a WebGL2-capable browser.

- Game: `/`
- 30-second animated trailer: `/trailer.html`
- Asset iteration gallery: `/progress.html`

To build for production:

```bash
npm run build
npm run preview
```

---

## Blender Asset Pipeline (Optional)

All 54 exported `.glb` models are already committed in `public/models/`. To regenerate or tweak models with **Blender 5.2+ LTS** on `PATH`:

```bash
blender --background --python blender/scripts/build_dungeon.py
blender --background --python blender/scripts/build_characters.py
blender --background --python blender/scripts/build_boss.py
blender --background --python blender/scripts/build_props.py
blender --background --python blender/scripts/build_traps.py
blender --background --python blender/scripts/render_reagent_icons.py
```

Audit all GLBs (grounding `min_y == 0.000 ± 0.035`, `PNU` attributes, triangle budgets):

```bash
python scripts/audit_glbs.py
```

---

## Project Structure

```text
├── blender/scripts/       # Procedural Blender 5.2 clay model & icon generators
├── docs/
│   ├── concepts/          # Concept art & target renders
│   ├── screenshots/       # Verified live WebGL2 captures
│   └── dungeon_floorplan.svg
├── public/
│   ├── icons/             # Transparent 256×256 reagent UI icons
│   ├── models/            # 54 audited .glb 3D assets
│   ├── progress/          # Visual iteration showcase renders
│   ├── textures/          # Seamless clay PBR maps (albedo/normal/roughness/emissive)
│   ├── progress.html      # Milestone comparison gallery
│   ├── trailer.html       # Trailer viewer page
│   └── trailer.mp4        # Final 30-second animated game trailer
├── scripts/               # GLB audit, PBR derivation, trailer & QA utilities
├── src/
│   ├── game/              # WFC generator, Three.js builder, entities, traps, audio, voice, minimap
│   ├── main.js            # Game loop, UI overlays, persistence & modal auto-pause
│   └── style.css          # Tactile claymation HUD & modal styling
├── index.html
└── vite.config.js         # Splits three into three-vendor chunk
```

---

## Contributing

Contributions, bug reports, and new clay asset ideas are welcome! Please read [CONTRIBUTING.md](./CONTRIBUTING.md) and our [Code of Conduct](./CODE_OF_CONDUCT.md) before opening a pull request.

## License

Released under the [MIT License](./LICENSE) © 2026 Razsk.
