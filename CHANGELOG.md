# Changelog

All notable changes to **Clay Alchemist Dungeon** are documented in this file.

## [1.1.0] — 2026-12-20

Added **8 unique Special Rooms** (**1 per floor** via non-repeating WFC shuffled bag, marked with a golden `★` on the Fog-of-War minimap, previewable with `?special=<id>`), expanding the audited asset library from **54 → 77 GLBs** (`failures=0`, constant `11/11` `PointLight` pool).

### Added
- **Shared Special Room Framework:** `docs/SPECIAL_ROOMS_PLAN.md`, `blender/scripts/build_special_rooms.py` (`--room <id>`), `src/game/specialRooms.js` (`SpecialRoomManager`), auto-pausing `#special-modal` choice overlay, `?special=<id>` URL override, `cam=special` debug preset, and minimap golden star marker.
- **Room 1 — The Master Kiln (`master_kiln`):** `kiln_furnace`, `clay_crucible`, `drying_rack`; `[F]` chooses 1 of 3 per-floor Tempering buffs; tossing `Gas [4]` near the hearth super-ignites the slag grate (`+1 Iron`, `+1 Aether`, `15 Gold`).
- **Room 2 — The Wishing Well (`wishing_well`):** `wishing_well`, `moss_lantern`; `[F]` (`15 Gold`) or tossing any potion triggers up to 3 seeded outcomes (*Full Heal + Elixir*, *+2 Lowest Reagents*, *30 Gold Fountain*, or *Cheeky Curse*).
- **Room 3 — The Goblin Armory (`goblin_armory`):** `weapon_rack`, `powder_crate_stack`, `banner_goblin`; chain-exploding crates or clean `[F]` cache reward (`+1 Ward Kit [6] + 25 Gold + 1 Iron`).
- **Room 4 — The Apothecary Greenhouse (`apothecary_greenhouse`):** `planter_bed`, `glass_bell_jar` (translucent cloche dome), `watering_can`; `[F]` harvests `Moss` + `Sulfur` while `Ember` fire permanently scorches unharvested planters.
- **Room 5 — Clockwork Pendulum Chamber (`clockwork_chamber`):** `gear_floor_plate`, `pressure_obelisk`, `pendulum_arch`; pulsing heat ring jammed via `Breach [3]` or `Ward Kit [6]`, plus Relic Dais (`+1 Max VIT` + full heal + `+2` charges).
- **Room 6 — Goblin Casino (`goblin_casino`):** `dice_table`, `gold_pile`, `velvet_stool`; `20 Gold` tumbling clay d6 wager (ambush / push / `50 Gold + Gem` jackpot), smashable stools & Thief patrol bias.
- **Room 7 — The Shattered Orrery (`shattered_orrery`):** `clay_orrery`, `star_mosaic_tile`, `scroll_pedestal`; orbiting brass gimbal planets, periodic root wave with safe pedestal zone, and 3 shatterable Resonance Crystals unlocking **Kiln Overcharge** + `+2 Aether`.
- **Room 8 — The Sunken Floodgate (`sunken_floodgate`):** `sluice_gate`, `moss_basin`, `pipe_spout`; `[F]` or `Breach [3]` toggles **Flooded ↔ Drained** (snuffs Flame Vents vs exposes sunken treasure & `+2.8m` drained Gas ignition surge).

## [1.0.0] — 2026-12-19

Initial public open-source release.

### Added
- **54 Audited Stop-Motion Clay GLBs** (`public/models/`): Modular dungeon tiles, intact & cracked breach walls, chunky 2-course foreground half-walls (`wall_half.glb`), sculpted subterranean void caps (`void_cap.glb`), jagged demolished-room ruin walls (`wall_broken_a/b/corner.glb`), hollow treasure chests with animated lids, 4 sculpted crafting reagents + transparent icons, 4 trap models, destructible props, alchemist & goblin cast (grunt, bomber, brute, thief), and the **Kiln Overseer** boss (`boss_kiln_golem.glb`).
- **Seeded Wave Function Collapse (WFC) Generator**: AC-3 propagation + BFS validation producing 30×20 floors with secret breach vaults, volatile keystone chambers, safe entry spawns, and incrementing per-floor seeds.
- **3 Rotating Floor Biomes & Boss Encounters**: *Terracotta Cellars*, *Sulfur Kilns*, and *Obsidian Vault*, with the **Kiln Overseer** mini-boss (ember slam attack & loot burst) every 3rd floor.
- **Combat & Alchemy Systems**: 4 wall-bouncing potions (**Ember**, **Cluster**, **Breach**, **Gas**) with reflected aim arcs, per-potion cooldowns, pickup charge bypass, friendly fire, low throw-over cover blockers, gas-cloud ignition synergy, and 8 crafting recipes at indestructible **Alchemy Stations** with a live 3D turntable preview.
- **Traps & Counterplay**: **Spikes**, **Flame Vents**, **Goo Basins**, and **Pentagram** 5-second root traps, plus elemental counters and permanent **Trap Ward Kits `[6]`**.
- **AI & Audio**: Obstacle-steering goblin patrols/chases, roaming **Lone Goblin Thief**, 5 distinct male character voice profiles with comic speech bubbles, procedural D-Dorian exploration underscore, portal-room theme, active-trap pizzicato cues, and rich trap/potion SFX.
- **UX, Minimap & Persistence**: Auto-pausing modals, Fog-of-War minimap (`[M]`) with portal compass needle, `Space • Dash` cooldown bar & dust puffs, floating damaged-entity/boss HP bars, crimson/orange damage vignette, unified reagent pouch HUD, skippable voiced intro, and `localStorage` persistence for settings and personal bests.
- **30-Second Animated Trailer**: Rendered and bundled at `public/trailer.mp4` with viewer page `public/trailer.html`.
