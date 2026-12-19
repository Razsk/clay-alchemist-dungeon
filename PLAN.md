# Clay Alchemist Dungeon — Master Plan & Shared Coordinate Contract

## Visual Target Aesthetic (from Nano Banana Concept Renders)
Handcrafted stop-motion claymation dungeon diorama (Aardman & Laika tabletop miniature studio photography aesthetic):
- **Tactile Clay Materials:** Matte plasticine/modeling clay (roughness `0.68–0.90`, subtle waxy raised ridges at `0.58`), soft hand-molded rounded edges, visible thumbprint/tool-dimple normal relief, slight organic asymmetry on every stone block, plank, urn, character limb, and hat.
- **Approved Color Palette:**
  - **Floor Flagstones:** Slate-grey/cool weathered blue-grey (`#5E626B` / `#4A4E57`), dark pinched clay mortar (`#272528`), sparse moss touches (`#4B6435`).
  - **Dungeon Masonry Walls:** Warm charcoal-ochre clay stone (`#6D625A` / `#554C46`) with recessed dark mortar (`#2A2422`).
  - **Destructible Breach Walls & Keystones:** Dark fractured slate (`#3D373B`) with unmistakable glowing amber-orange (`#FF8C24`) and alchemical violet (`#B84DFF`) internal cracks.
  - **Alchemist:** Crooked plum-indigo pointed hat & tunic (`#4C4A82` / `#3E3D6B`), warm leather satchel/bandolier (`#6E452B`), brass goggles (`#C89A3C`), warm clay skin (`#D29A76`), fluffy off-white clay beard (`#E6E0D6`), dark chocolate cuffed boots (`#4A3122`).
  - **Goblins:** Matte olive-moss clay (`#6C8142` / `#596C36`), sage-yellow highlights (`#859B4E`), ragged leather loincloth (`#694730`), glossy black/amber bead eyes (`#0F0F0F`, `#F0B830`), dark wooden club (`#6E492D`).
  - **Terracotta Urns:** Hand-coiled warm terracotta (`#B65D3B` / `#9E4B2D`), ochre & glazed turquoise relic accents (`#388E8E`).
  - **Treasure Chests:** Walnut clay wood planks (`#5D3B26`), hammered dark iron (`#39393E`), brass/gilded gold trim (`#C9962D` / `#E4B63F`).
  - **Potions & Explosions:** Ember Flask (`#FF8E1C`), Cluster Vial (`#4CD964`), Demolition Breach Mortar (`#C04DFF`), sculpted lumpy stop-motion explosion puffs cycling cream-yellow core → amber-orange → deep plum-violet smoke!
- **Lighting Mood:** Warm golden tabletop torch key + soft cool twilight-indigo ambient fill + subtle studio rim light separating every figurine silhouette from dark dungeon backdrop; dramatic cutaway diorama slab edges floating over a deep dark studio background (`#121118`).
- **Animation Signature:** Stepped 12-fps stop-motion poses (`Math.floor(t * 12) / 12`) with clay squash-and-stretch on throws, jumps, hits, and explosions.

## Shared Coordinate Contract (Blender ↔ Three.js)
- **Unit Scale:** `1.0 unit = 1.0 meter`.
- **Three.js World Axes:** `+Y` up, `+Z` forward, `+X` right.
- **Grid Scale:** `TILE_SIZE = 2.0m` per dungeon tile. Walkable floor surface is **strictly `y = 0.0`**.
- **Blender Export Contract (`export_yup=True`):**
  - Blender `+Z` maps to Three.js `+Y`.
  - Blender `-Y` maps to Three.js `+Z` (asset forward faces Blender `-Y`).
  - All standing props/characters/walls/pillars/urns/chests/stairs MUST satisfy **`min_z == 0.0`** in Blender (`min_y == 0.0` in Three.js), evaluated AFTER all modifiers via `depsgraph`.
  - All floor slabs MUST satisfy **`max_z == 0.0`** in Blender (`max_y == 0.0` in Three.js) extending downward to `z = -0.45m` for chunky cutaway diorama slab sides.

### Canonical Asset Dimensions & Footprints
| Asset Slug | Category | Target Size (Blender W × D × H) | Ground Mode |
| --- | --- | --- | --- |
| `alchemist` | Character | `0.85 × 0.70 × 1.45m` | bottom (`min_z=0`) |
| `goblin_grunt` | Character | `0.78 × 0.60 × 1.05m` | bottom (`min_z=0`) |
| `goblin_bomber` | Character | `0.74 × 0.65 × 1.00m` | bottom (`min_z=0`) |
| `goblin_brute` | Character | `1.10 × 0.95 × 1.42m` | bottom (`min_z=0`) |
| `potion_ember` | Projectile | `0.34 × 0.34 × 0.44m` | bottom (`min_z=0`) |
| `potion_cluster` | Projectile | `0.38 × 0.38 × 0.44m` | bottom (`min_z=0`) |
| `potion_breach` | Projectile | `0.42 × 0.42 × 0.50m` | bottom (`min_z=0`) |
| `urn_tall` | Prop | `0.62 × 0.62 × 0.95m` | bottom (`min_z=0`) |
| `urn_round` | Prop | `0.68 × 0.68 × 0.72m` | bottom (`min_z=0`) |
| `urn_sealed` | Prop | `0.60 × 0.60 × 0.85m` | bottom (`min_z=0`) |
| `urn_shard_a/b` | Debris | `0.28 × 0.22 × 0.14m` | bottom (`min_z=0`) |
| `chest_wood` | Prop | `1.05 × 0.72 × 0.78m` | bottom (`min_z=0`) |
| `chest_gilded` | Prop | `1.08 × 0.75 × 0.82m` | bottom (`min_z=0`) |
| `chest_plank` | Debris | `0.56 × 0.18 × 0.08m` | bottom (`min_z=0`) |
| `coin_clay` | Loot | `0.26 × 0.26 × 0.07m` | bottom (`min_z=0`) |
| `gem_clay` | Loot | `0.24 × 0.24 × 0.34m` | bottom (`min_z=0`) |
| `powder_keg` | Hazard | `0.72 × 0.72 × 0.86m` | bottom (`min_z=0`) |
| `torch_sconce` | Fixture | `0.30 × 0.42 × 0.82m` | bottom (`min_z=0`) |
| `alchemy_table` | Prop | `1.45 × 0.76 × 0.95m` | bottom (`min_z=0`) |
| `clay_puff` | VFX | `0.85 × 0.85 × 0.80m` | bottom (`min_z=0`) |
| `floor_tile_a/b` | Dungeon | `2.00 × 2.00 × 0.45m` | top (`max_z=0`) |
| `floor_cracked` | Dungeon | `2.00 × 2.00 × 0.45m` | top (`max_z=0`) |
| `wall_solid` | Dungeon | `2.00 × 0.62 × 2.55m` | bottom (`min_z=0`) |
| `wall_corner` | Dungeon | `0.85 × 0.85 × 2.75m` | bottom (`min_z=0`) |
| `wall_arch` | Dungeon | `2.00 × 0.72 × 2.65m` | bottom (`min_z=0`) |
| `wall_cracked` | Dungeon | `2.00 × 0.62 × 2.55m` | bottom (`min_z=0`) |
| `pillar_solid` | Dungeon | `0.82 × 0.82 × 2.70m` | bottom (`min_z=0`) |
| `pillar_keystone` | Dungeon | `0.90 × 0.90 × 2.75m` | bottom (`min_z=0`) |
| `rubble_chunk_a/b` | Debris | `0.48 × 0.38 × 0.34m` | bottom (`min_z=0`) |
| `timber_beam` | Debris | `1.05 × 0.24 × 0.20m` | bottom (`min_z=0`) |
| `exit_stairs` | Dungeon | `2.00 × 2.00 × 2.25m` | bottom (`min_z=0`) |

## Core Gameplay Specification
- **Twin-Stick Controls:**
  - Left stick / `WASD`: Camera-relative movement. `Space`/`Shift`/`LT`/`A`: Clay dash roll.
  - Right stick / `Arrow keys` / Mouse cursor: 360° aim reticle + dotted parabolic throw arc + blast radius preview. Left click / hold or Right Stick push > 0.55 or `RT` throws potions!
  - Camera Rotation: `Q`/`E`, Right/Middle Mouse drag, Gamepad `LB`/`RB`; `R` resets yaw to default 45° isometric 3/4 view.
  - Potion Hotbar: `1` Ember Flask (fast balanced blast), `2` Cluster Vial (3-way bouncing sub-flasks for clearing urns & goblin packs), `3` Demolition Breach Mortar (huge shockwave that cracks breach walls & collapses keystone pillars to blow up entire dungeon rooms!).
- **Room Demolition Mechanic:** Unstable dungeon rooms contain **Cracked Load-Bearing Keystone Pillars** (`pillar_keystone.glb`) and hairline cracked floor tiles. Blowing up the keystones triggers a dramatic multi-wave **`detonateRoom(roomId)`** explosion shattering outer room walls, arches, keystones, and perimeter diorama tiles into tumbling Blender rubble while revealing secret loot and leaving a safe walkable ruined central path!
- **Progression:** Multi-floor dungeon (`Floor 1: The Alchemist's Trial`, `Floor 2: The Sunken Kiln`, `Floor 3+: The Powder Catacombs`), coin/gem score, rooms demolished counter, destructible urns/chests/kegs/tables/walls, 3 distinct goblin archetypes.

## Milestones
- [x] Phase 1: Nano Banana visual target concept renders & `PLAN.md`
- [ ] Phase 2: 2D SVG spatial grounding floorplan (`docs/dungeon_floorplan.svg`)
- [ ] Phase 3: Blender 4.0 install, 7 seamless Nano Banana clay PBR textures, 29 Blender `.glb` assets, GLB grounding audit, full playable Three.js game
- [ ] Phase 4: Visual Target Upgrade Loop (2 rounds Screenshot → Nano Banana → real 3D upgrades)
- [ ] Phase 5: Adversarial Art Director Critic Loop (≥ 9/10 across 4 diagnostic views), functional Playwright verification, `progress.html` milestone gallery, preview server & bookmark artifacts
