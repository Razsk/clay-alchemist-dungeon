# Special Rooms Master Plan — One Unique Room Per Floor

**Goal:** Add **8 unique Special Rooms** to *Clay Alchemist Dungeon*, with **exactly 1 special room per floor** generated via seeded WFC selection (non-repeating shuffled bag across floors, plus `?special=<type>` QA override). Rooms are implemented, audited, live-verified in WebGL2, committed, and pushed to `main` **strictly one at a time**.

## Shared Architectural Invariants
- **Constant PointLight Pool (`11/11`):** Zero dynamic `THREE.PointLight`s. All glows use emissive clay materials + `effects.createGlowPool()`.
- **GLB Audit (`python scripts/audit_glbs.py`):** Every new model passes `failures=0`, `PNU` vertex attributes, `<= 14,000 tris`, grounded at `min_y == 0.000 ± 0.035` (`max_y == 0.0` only for `floor_*` slugs).
- **Clean Capture (`body.clean-capture`):** All HUD elements, minimap markers, and special modals hide cleanly.
- **Asset Growth:** `54` baseline GLBs → **`77` GLBs** after Room 8 (`+23` sculpted models via `blender/scripts/build_special_rooms.py -- --room <id>`).

## Shared Framework Contract
- **WFC Selection (`src/game/wfcDungeon.js` + `src/game/dungeonLayouts.js`):**
  - Export `SPECIAL_ROOM_TYPES = [...]` (appended room-by-room as shipped).
  - Accept `opts = { forcedSpecialRoom: null }` in `generateWFCDungeon(floorNum, seed, opts)` / `createFloorLayout`.
  - Select 1 non-entry, non-exit, non-secret, non-destructible spacious chamber per floor (`room.special = typeId`, `room.name = SPECIAL_ROOM_NAMES[typeId]`), reserving centerpiece & perimeter tiles clear of `doorwayClear`.
  - Return `layout.specialRoom = { id, type, name, room, props, centerTx, centerTz }`.
- **Runtime Manager (`src/game/specialRooms.js`):**
  - `SpecialRoomManager(scene, assets, dungeon, effects, audio, entities)` exposing:
    `spawn(layout)`, `update(dt, time, player, goblins)`, `getNearestInteract(px, pz)`, `interact(target)`, `onExplosionAt(x, z, radius, palette)`, `onPotionLanded(x, z, potionId)`, `getDebugState()`, `clear()`.
- **UI & Telemetry (`minimap.js`, `debugApi.js`, `main.js`, `index.html`, `style.css`):**
  - Golden star (`★`) minimap marker once the special room is discovered.
  - `#special-modal` reusable choice overlay (auto-pauses simulation, hides in `clean-capture`).
  - `?special=<id>` URL override + `cam=special` preset + `specialRoom` in `window.__GAME_DEBUG__.getState()`.

## Room-by-Room Specifications (`54 → 77` GLBs)

| # | Room ID | Name | New GLBs (Count → Total) | Core Interactive Mechanic |
|---|---|---|---|---|
| 1 | `master_kiln` | The Master Kiln | `kiln_furnace`, `clay_crucible`, `drying_rack` (+3 → 57) | `[F]` opens `#special-modal` for 1-per-floor Tempering (`+25% Ember dmg`, `+1 Cluster bomblet`, or `-25% Breach CD`). Tossing `Gas [4]` near the furnace arch super-ignites it, showering `Iron` + `Aether` + 15 gold! |
| 2 | `wishing_well` | The Wishing Well | `wishing_well`, `moss_lantern` (+2 → 59) | `[F]` drops 15 Gold (up to 3 wishes) OR landing any potion inside triggers a turquoise splash & 1 of 4 seeded outcomes: *Full Heal + Elixir*, *+2 Scarce Reagents*, *30 Gold Fountain*, or *Cheeky Curse (2 grunts + coins)*. |
| 3 | `goblin_armory` | The Goblin Armory | `weapon_rack`, `powder_crate_stack`, `banner_goblin` (+3 → 62) | Guarded by Brute + Bomber squad with chain-reacting powder crates and a reinforced gilded cache. Blast crates to wipe guards (scorching cache to ~70%) or clear cleanly & `[F]` open for full stash + guaranteed **Ward Kit `[6]`**. |
| 4 | `apothecary_greenhouse` | The Apothecary Greenhouse | `planter_bed`, `glass_bell_jar`, `watering_can` (+3 → 65) | 3 harvestable `planter_bed`s (`[F]` for free `Glow-Moss`/`Sulfur`) + fragile `glass_bell_jar`s (`Aether`/`Moss`). Fire/Ember blasts permanently scorch unharvested planters into ash! |
| 5 | `clockwork_chamber` | The Clockwork Pendulum Chamber | `gear_floor_plate`, `pressure_obelisk`, `pendulum_arch` (+3 → 68) | 12-fps spinning floor gear & pulsing danger rings around a Relic Dais (`[F]` claims `+1 Max VIT` + heal + `+2` random potion charges). Hit `pressure_obelisk` with `Breach [3]` or `Ward Kit [6]` to jam permanently. |
| 6 | `goblin_casino` | The Goblin Casino / Dice Pit | `dice_table`, `gold_pile`, `velvet_stool` (+3 → 71) | Low throw-over `dice_table` + smashable stools (Thief prefers visiting). `[F]` wagers 20 Gold (up to 3 rolls) with a physical tumbling clay d6: `1–2` bomb + 2 grunts, `3–4` refund + 1 scarce reagent, `5–6` **50 Gold + Gem jackpot!** |
| 7 | `shattered_orrery` | The Shattered Orrery | `clay_orrery`, `star_mosaic_tile`, `scroll_pedestal` (+3 → 74) | Orbiting clay planets & 3 shatterable resonance crystals; pulses a brief 1.5s root wave outside the safe pedestal ring. Breaking all 3 harmonizes the orrery and awards **Kiln Overcharge** + `2× Aether Shards`. |
| 8 | `sunken_floodgate` | The Sunken Floodgate | `sluice_gate`, `moss_basin`, `pipe_spout` (+3 → 77) | `[F]` on `sluice_gate` (or `Breach [3]`) toggles **Flooded ↔ Drained**: *Flooded* snuffs Flame Vents, lightly slows (`0.78×`), floats Sealed Urn raft; *Drained* exposes `Iron`/`Aether` caches & boosts `Gas [4]` ignition radius `+30%`. |

## Per-Room Verification & Release Gate
For every room `k` (`1..8`):
1. Blender export (`--room <id>`) + `python scripts/audit_glbs.py` (`failures=0`, exact GLB total).
2. Register in `assets.js`, add layout in `wfcDungeon.js`, wire mechanics in `specialRooms.js`.
3. `node --check` on touched JS files + `npm run build` exit `0` + HTTP `200` on `http://127.0.0.1:4173/`.
4. Live WebGL2 QA via `browser` subagent (`Model: "flash"`): confirm `loadedModels`, `consoleErrors: 0`, `pointLightCount: 11`, `visiblePointLightCount: 11`, `specialRoom.type === '<id>'`, and visually inspect clean screenshot via `read_file`.
5. Save screenshot to `docs/screenshots/special_<id>.png`, commit & push to `origin/main`, update progress steps, and notify the user!
