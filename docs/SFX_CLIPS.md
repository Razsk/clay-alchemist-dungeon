# Clay Alchemist Dungeon — Generated SFX & Ambience Catalog

- **Generator:** `OpenMOSS-Team/MOSS-SoundEffect-v2.0` via Shadow PC VoiceStudio (`/api/sfx/generate`)
- **Format:** Ogg/Opus (`44.1 kHz` stereo, 96 kbps one-shots / 80 kbps seamless loops)
- **Manifest:** `public/audio/sfx/manifest.json`
- **Total Generated:** **43** logical IDs / **55** `.ogg` files (901.5 KB total)
- **Engine Integration:** `ClayAudio` (`src/game/audio.js`) with automatic procedural Web Audio fallback, `SpecialRoomManager` (`src/game/specialRooms.js`), `EntityManager` (`src/game/entities.js`), and proximity ambience loop updates in `src/main.js`.

## Phase 1 — Core Gameplay & Claymation Foley (`public/audio/sfx/core/`)

| Clip ID | Scope / Room | Files (Duration, Size, Seed) | Gain / Jitter | Loop | Prompt |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `urn_break` | `core` | `core/urn_break_0.ogg` (1.51s, 19.0 KB, seed `712873894`)<br>`core/urn_break_1.ogg` (1.51s, 19.8 KB, seed `1516430530`)<br>`core/urn_break_2.ogg` (1.36s, 14.6 KB, seed `1253683066`) | `0.85` / `±8%` | No | terracotta clay pottery urn shattering into ceramic shards on a stone floor, crisp dry foley, no music |
| `potion_bounce_wall` | `core` | `core/potion_bounce_wall_0.ogg` (0.85s, 11.2 KB, seed `1493401926`)<br>`core/potion_bounce_wall_1.ogg` (0.42s, 5.8 KB, seed `1381325478`) | `0.72` / `±10%` | No | thick glass potion bottle clinking crisply against a stone wall without breaking, short dry foley, no music |
| `potion_bounce_floor` | `core` | `core/potion_bounce_floor_0.ogg` (0.96s, 13.4 KB, seed `1751501780`)<br>`core/potion_bounce_floor_1.ogg` (0.96s, 12.8 KB, seed `491466677`) | `0.65` / `±10%` | No | small thick glass flask bouncing with a dull clink on stone dungeon tile, short dry foley, no music |
| `throw` | `core` | `core/throw_0.ogg` (0.96s, 8.1 KB, seed `1485508257`)<br>`core/throw_1.ogg` (0.15s, 2.3 KB, seed `2129031826`) | `0.72` / `±8%` | No | wooden cork pop followed by a quick cloth whoosh throwing a small bottle, crisp foley, no music |
| `chest_clasp` | `core` | `core/chest_clasp.ogg` (1.24s, 15.6 KB, seed `960747903`) | `0.82` / `±4%` | No | heavy iron treasure chest latch clunking open with a short creaking wooden lid, crisp foley, no music |
| `ember_blast` | `core` | `core/ember_blast_0.ogg` (1.71s, 13.4 KB, seed `933325330`)<br>`core/ember_blast_1.ogg` (1.71s, 13.9 KB, seed `906547764`) | `0.88` / `±7%` | No | fiery alchemical glass potion bursting with a punchy flame blast and crackling embers, dry SFX, no music |
| `cluster_pop` | `core` | `core/cluster_pop.ogg` (1.48s, 13.9 KB, seed `1932729654`) | `0.85` / `±6%` | No | rapid popping chain of three small ceramic firecracker bomblets detonating in quick succession, crisp SFX, no music |
| `breach_boom` | `core` | `core/breach_boom_0.ogg` (2.26s, 20.9 KB, seed `1648652853`)<br>`core/breach_boom_1.ogg` (2.31s, 23.9 KB, seed `1104124645`) | `0.92` / `±5%` | No | heavy deep seismic mortar explosion blasting stone masonry with tumbling rock rubble, punchy SFX, no music |
| `gas_hiss` | `core` | `core/gas_hiss.ogg` (1.59s, 14.1 KB, seed `1701042532`) | `0.78` / `±5%` | No | pressurized glass vial breaking and hissing a dense alchemical vapor gas cloud, crisp foley, no music |
| `gas_ignite` | `core` | `core/gas_ignite.ogg` (1.91s, 17.1 KB, seed `1771789400`) | `0.90` / `±5%` | No | sudden whooshing fuel-air gas fireball ignition explosion with deep flame swell, punchy SFX, no music |
| `explosion` | `core` | `core/explosion_0.ogg` (1.90s, 17.5 KB, seed `778134048`)<br>`core/explosion_1.ogg` (1.91s, 17.9 KB, seed `527743198`) | `0.88` / `±6%` | No | warm punchy alchemical bomb detonation with scattering terracotta and stone debris, dry SFX, no music |
| `room_collapse` | `core` | `core/room_collapse.ogg` (3.31s, 24.4 KB, seed `2081020158`) | `0.95` / `±3%` | No | massive subterranean stone dungeon ceiling cave-in with deep tectonic rumble and falling boulders, no music |
| `trap_snap` | `core` | `core/trap_snap_0.ogg` (0.79s, 8.7 KB, seed `450757220`)<br>`core/trap_snap_1.ogg` (1.11s, 9.9 KB, seed `178571357`) | `0.85` / `±6%` | No | heavy iron floor spike bear trap snapping shut with sharp metallic clang and thud, crisp foley, no music |
| `flame_jet` | `core` | `core/flame_jet.ogg` (1.71s, 14.0 KB, seed `1274077025`) | `0.80` / `±5%` | No | pressurized dungeon wall nozzle blasting a fierce jet of flamethrower fire, crisp SFX, no music |
| `goo_squelch` | `core` | `core/goo_squelch_0.ogg` (0.89s, 11.3 KB, seed `530484853`)<br>`core/goo_squelch_1.ogg` (1.12s, 13.2 KB, seed `1360510688`) | `0.75` / `±8%` | No | thick wet sticky clay slime squelching underfoot with bubbly mud texture, crisp foley, no music |
| `goo_crust` | `core` | `core/goo_crust.ogg` (1.29s, 16.1 KB, seed `2090202214`) | `0.78` / `±6%` | No | wet slime sizzling and hardening into a brittle cracking ceramic crust, crisp foley, no music |
| `pentagram_trap` | `core` | `core/pentagram_trap.ogg` (1.91s, 21.3 KB, seed `1197867101`) | `0.82` / `±4%` | No | dark arcane stone rune activating with ominous deep hum and eerie metallic bell resonance, no music |
| `craft_brew` | `core` | `core/craft_brew.ogg` (1.91s, 20.8 KB, seed `1083990593`) | `0.82` / `±4%` | No | bubbling glass alchemy cauldron fizzing to completion followed by a bright cork pop and glass clink, no music |
| `reagent_pickup` | `core` | `core/reagent_pickup_0.ogg` (1.01s, 13.5 KB, seed `1233750449`)<br>`core/reagent_pickup_1.ogg` (1.01s, 13.6 KB, seed `399079815`) | `0.74` / `±7%` | No | two small glass apothecary reagent vials clinking gently together, crisp clean foley, no music |

## Phase 2 — Special Rooms One-Shot SFX (`public/audio/sfx/special/`)

| Clip ID | Scope / Room | Files (Duration, Size, Seed) | Gain / Jitter | Loop | Prompt |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `kiln_temper` | `master_kiln` | `special/kiln_temper.ogg` (1.79s, 14.3 KB, seed `1078396817`) | `0.86` / `±4%` | No | hot ceramic flask quenched in glowing forge embers with crisp steam hiss and warm resonant anvil ring, no music |
| `kiln_grate_blast` | `master_kiln` | `special/kiln_grate_blast.ogg` (2.51s, 25.5 KB, seed `1800327457`) | `0.92` / `±4%` | No | heavy cast iron furnace grate blowing apart with roaring kiln fire backdraft and clattering metal slag, no music |
| `well_toss_splash` | `wishing_well` | `special/well_toss_splash.ogg` (1.91s, 19.3 KB, seed `892440091`) | `0.82` / `±5%` | No | coin tumbling down a deep stone well into an echoing water splash, crisp cavern foley, no music |
| `well_bless` | `wishing_well` | `special/well_bless.ogg` (2.31s, 28.5 KB, seed `261573686`) | `0.82` / `±3%` | No | shimmering magical subterranean water ripple with gentle resonant crystal chime, uplifting SFX, no music |
| `well_curse` | `wishing_well` | `special/well_curse.ogg` (2.11s, 18.8 KB, seed `424549009`) | `0.85` / `±4%` | No | ominous hollow stone well rumble with dark bubbling water and eerie cavern groan, no music |
| `armory_rack_claim` | `goblin_armory` | `special/armory_rack_claim.ogg` (1.74s, 15.6 KB, seed `362473239`) | `0.84` / `±4%` | No | iron weapons clattering on a wooden rack with heavy leather strap and metal clasp unlocking, crisp foley, no music |
| `armory_crate_boom` | `goblin_armory` | `special/armory_crate_boom.ogg` (2.31s, 25.6 KB, seed `1945356574`) | `0.90` / `±5%` | No | black powder wooden crate exploding with sharp splintering wooden planks and flying debris, punchy SFX, no music |
| `greenhouse_harvest` | `apothecary_greenhouse` | `special/greenhouse_harvest.ogg` (0.94s, 10.5 KB, seed `1771034060`) | `0.80` / `±6%` | No | crisp garden shears snipping fresh herbs with soft leafy botanical rustle, clean foley, no music |
| `greenhouse_belljar_break` | `apothecary_greenhouse` | `special/greenhouse_belljar_break.ogg` (1.61s, 17.4 KB, seed `1835968720`) | `0.84` / `±7%` | No | thin delicate glass bell jar dome shattering into sparkling shards on a stone floor, crisp foley, no music |
| `greenhouse_scorch` | `apothecary_greenhouse` | `special/greenhouse_scorch.ogg` (1.61s, 15.0 KB, seed `1790710550`) | `0.82` / `±5%` | No | dry greenhouse leaves and herbs sizzling and crackling rapidly into ash, crisp fire foley, no music |
| `clock_wind_telegraph` | `clockwork_chamber` | `special/clock_wind_telegraph.ogg` (1.04s, 18.5 KB, seed `189459680`) | `0.80` / `±4%` | No | tense brass clockwork ratchet mechanism winding up tightly with sharp metallic ticks, crisp foley, no music |
| `clock_gear_pulse` | `clockwork_chamber` | `special/clock_gear_pulse.ogg` (1.25s, 10.1 KB, seed `1897666618`) | `0.86` / `±4%` | No | heavy pneumatic brass gear piston slamming down with a pressurized steam burst and metallic clank, no music |
| `clock_jam` | `clockwork_chamber` | `special/clock_jam.ogg` (2.11s, 19.2 KB, seed `852061146`) | `0.88` / `±4%` | No | heavy metal wrench clunking into spinning brass gears causing a grinding screech that winds to a dead stop, no music |
| `clock_relic_claim` | `clockwork_chamber` | `special/clock_relic_claim.ogg` (0.63s, 8.2 KB, seed `445896823`) | `0.84` / `±3%` | No | antique brass pocket watch chime with ornate clockwork clasp unlocking cleanly, warm resonant foley, no music |
| `casino_dice_roll` | `goblin_casino` | `special/casino_dice_roll.ogg` (1.24s, 19.3 KB, seed `731447678`) | `0.84` / `±6%` | No | chunky wooden and bone dice rattling and tumbling across a wooden tavern table, crisp dry foley, no music |
| `casino_jackpot` | `goblin_casino` | `special/casino_jackpot.ogg` (2.51s, 25.2 KB, seed `2007273654`) | `0.88` / `±3%` | No | cascading shower of gold coins spilling onto wood accompanied by a cheerful ringing brass bell, no music |
| `casino_stool_smash` | `goblin_casino` | `special/casino_stool_smash.ogg` (1.20s, 11.0 KB, seed `356872661`) | `0.82` / `±7%` | No | wooden tavern barstool smashing and splintering apart on a stone floor, crisp foley, no music |
| `orrery_telegraph` | `shattered_orrery` | `special/orrery_telegraph.ogg` (1.11s, 10.9 KB, seed `897421969`) | `0.78` / `±4%` | No | rising crystalline astral resonance hum building energy on brass rings, clean sci-fantasy SFX, no music |
| `orrery_astral_wave` | `shattered_orrery` | `special/orrery_astral_wave.ogg` (2.11s, 21.4 KB, seed `1159424446`) | `0.86` / `±4%` | No | deep resonant celestial brass and crystal shockwave pulse echoing in a stone chamber, no music |
| `orrery_crystal_shatter` | `shattered_orrery` | `special/orrery_crystal_shatter_0.ogg` (1.61s, 19.1 KB, seed `452124264`)<br>`special/orrery_crystal_shatter_1.ogg` (1.56s, 16.6 KB, seed `1566487042`) | `0.84` / `±3%` | No | musical glowing quartz crystal shattering into sparkling resonant shards, bright ringing foley, no music |
| `orrery_harmonize` | `shattered_orrery` | `special/orrery_harmonize.ogg` (2.68s, 35.9 KB, seed `1425296944`) | `0.88` / `±2%` | No | rotating brass astrolabe rings locking together into a lush resonant celestial harmonic chime, no music |
| `floodgate_valve_turn` | `sunken_floodgate` | `special/floodgate_valve_turn.ogg` (1.36s, 12.7 KB, seed `353647101`) | `0.85` / `±5%` | No | rusty iron sluice gate valve wheel squeaking and clanking heavily as it spins, crisp mechanical foley, no music |
| `floodgate_drain` | `sunken_floodgate` | `special/floodgate_drain.ogg` (2.51s, 20.1 KB, seed `653562255`) | `0.84` / `±4%` | No | heavy rushing water swirling and gurgling rapidly down a stone dungeon drain, echoing cavern foley, no music |
| `floodgate_flood` | `sunken_floodgate` | `special/floodgate_flood.ogg` (2.51s, 20.5 KB, seed `1139545541`) | `0.84` / `±4%` | No | surging torrent of water cascading from a sluice pipe to fill a stone basin, wet splashing foley, no music |
| `floodgate_gas_surge` | `sunken_floodgate` | *(not generated)* | `0.88` / `±4%` | No | wet stone cavern steam hiss igniting into a booming echoing gas fireball, punchy SFX, no music |

## Phase 3 — Special Room Ambience Loops & Boss SFX (`ambience/` & `boss/`)

| Clip ID | Scope / Room | Files (Duration, Size, Seed) | Gain / Jitter | Loop | Prompt |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `amb_master_kiln` | `master_kiln` | *(not generated)* | `0.28` / `±0%` | Yes (8s xfade) | steady warm crackling pottery kiln furnace fire and muffled hearth draft, seamless quiet ambient loop, no music |
| `amb_wishing_well` | `wishing_well` | *(not generated)* | `0.28` / `±0%` | Yes (8s xfade) | gentle echoing subterranean stone well water drips and soft calm cavern air, seamless ambient loop, no music |
| `amb_armory` | `goblin_armory` | *(not generated)* | `0.24` / `±0%` | Yes (8s xfade) | quiet timber dungeon armory room tone with subtle creaking wood and faint distant iron clink, seamless ambient loop, no music |
| `amb_greenhouse` | `apothecary_greenhouse` | *(not generated)* | `0.26` / `±0%` | Yes (8s xfade) | calm humid glass greenhouse ambience with soft condensation water droplets and gentle leaf rustle, seamless loop, no music |
| `amb_clockwork` | `clockwork_chamber` | *(not generated)* | `0.28` / `±0%` | Yes (8s xfade) | steady rhythmic antique brass clockwork pendulum ticking and softly whirring gears, seamless ambient loop, no music |
| `amb_casino` | `goblin_casino` | *(not generated)* | `0.24` / `±0%` | Yes (8s xfade) | subtle cozy underground wooden tavern room tone with quiet clinking coins and gentle timber creaks, seamless loop, no music |
| `amb_orrery` | `shattered_orrery` | *(not generated)* | `0.26` / `±0%` | Yes (8s xfade) | ethereal soft hum of slowly rotating brass astrolabe rings and faint crystal resonance, seamless ambient loop, no music |
| `amb_floodgate` | `sunken_floodgate` | *(not generated)* | `0.28` / `±0%` | Yes (8s xfade) | steady stream of water pouring from a stone pipe into a flooded mossy dungeon basin, seamless ambient loop, no music |
| `boss_slam` | `boss` | *(not generated)* | `0.94` / `±5%` | No | colossal ceramic and iron golem slamming a stone dungeon floor with a thunderous shockwave thud, no music |
| `boss_keystone_crack` | `boss` | *(not generated)* | `0.92` / `±5%` | No | massive glazed ceramic armor plate cracking and fracturing loudly with deep stone resonance, no music |
| `boss_backdraft` | `boss` | *(not generated)* | `0.92` / `±4%` | No | explosive furnace kiln backdraft roaring and sputtering violently inside a giant iron stove, no music |
| `boss_phase_shift` | `boss` | *(not generated)* | `0.90` / `±3%` | No | superheated industrial pottery kiln roaring to full pressure with booming metallic groan and hiss, no music |
| `boss_defeat` | `boss` | *(not generated)* | `0.95` / `±2%` | No | colossal terracotta clay golem shattering apart in a massive cascading ceramic and stone rubble collapse, no music |
