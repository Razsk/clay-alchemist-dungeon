# Changelog

All notable changes to **Clay Alchemist Dungeon** are documented in this file.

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
