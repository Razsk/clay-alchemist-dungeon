import * as THREE from 'three';

/**
 * World-projected claymation comic speech bubble system with per-speaker & global cooldowns,
 * randomized witty dialogue banks, distinct character themes, and VoiceManager narration.
 */
const BANTER_BANK = {
  floor_start: [
    'Fresh clay, fresh mayhem. Mind the kiln cracks!',
    'Floor {floor}! Smells like sulfur and poor masonry.',
    'Time to turn ancient pottery into profitable rubble.',
    'Keep the brew warm and the fuses shorter!',
  ],
  wall_breach: [
    'Ooh, hollow mortar! My favorite kind of door.',
    'Knock knock — it’s a breach flask!',
    'Secret vault spotted! Nobody tell the building inspector.',
    'One pinch of purple boom, and voilà — a skylight!',
  ],
  room_demo: [
    'Timber! Er… terracotta! Mind your hat!',
    'I call that "open-concept alchemy"!',
    'WHOOSH! That chamber had it coming!',
    'Now THAT is how you remodel a dungeon!',
  ],
  chest_clean: [
    'Gentle clasp, full stash. Proper gentleman’s alchemy!',
    'Not a single coin singed. Splendid!',
    'Aha! Preserved in mint clay condition!',
    'Why blow it up when a brass latch works?',
  ],
  chest_blast: [
    'Oops—too much boom, half the sparkle!',
    'Well, it’s open… mostly into dust.',
    'Note to self: try the latch next time.',
    'Crispy loot! Only mildly vaporized.',
  ],
  heal_drink: [
    'Mmm, rose-petal ceramic fizz. Right as rain!',
    'Back together! Not even a hairline crack left.',
    'Ah, vintage healing clay. Delicious!',
    'Good as newly fired!',
  ],
  heal_pocket: [
    'Already patched up—saving this elixir for later!',
    'One shiny rose-vial tucked snugly in the satchel.',
    'Keep it corked until the goblins get spicy.',
    'A spare mend-flask! Smart wizard.',
  ],
  trap_hit: [
    'YOWCH! Who left floor-teeth in the hallway?!',
    'Hot boots! Hot boots! HOT BOOTS!',
    'My poor clay toes! Watch the tiles!',
    'Oof! That stung right through the glaze.',
  ],
  goblin_spot: [
    'INTRUDER! Get the pointy beard!',
    'Wizard alert! Hide the shiny pots!',
    'Hey! He’s melting our floorboards!',
    'Sound the clay-kazoo! Attack!',
  ],
  goblin_patrol: [
    'Same corridor, same moss…',
    'Did I leave the kiln on?',
    'Left foot, right foot, guard the junk.',
    'Quiet shift. Bet nothing explodes.',
  ],
  goblin_panic: [
    'SCATTER! The roof’s coming down!',
    'Not the good urns! RUN!',
    'That’s a BIG flask—leggo, leggo!',
    'My eyebrows! Save the kegs!',
  ],
  goblin_throw: [
    'Catch this, hat-man!',
    'Special delivery—extra crunchy!',
    'Heads up! Well, actually, duck!',
    'Bombs away, heh-heh!',
  ],
  thief_steal: [
    'Yoink! Mine now, butterfingers!',
    'Ooh, unattended shinies! Don’t mind if I do!',
    'Finder’s keepers, slowpoke!',
    'Cha-ching! Into the sack it goes!',
  ],
  thief_flee: [
    'Can’t catch these nimble clay toes!',
    'Too slow, bearded boom-man!',
    'Hehe, try keeping up with the bag!',
    'Nope! Not sharing a single pebble!',
  ],
  thief_killed: [
    'Payday! Every last coin accounted for!',
    'Ha! Dropped the whole glistening fortune!',
    'Thank you kindly for holding my gold!',
    'Case closed — jacket pocketed!',
  ],
  multi_kill: [
    'A tidy bouquet of kabooms!',
    'Two… three… kiln-tastic combo!',
    'Sweep the board! Encore!',
    'Boom goes the goblin choir!',
  ],
  // Round 2 expansion events
  friendly_fire: [
    'BLAST! Note to self: stand FURTHER back!',
    'Ack—singed my own glorious beard!',
    'Whoops! Forgot the safety radius again.',
    'Self-toasted alchemist! Not the recipe!',
  ],
  pentagram_root: [
    'Gah! My boots are glued by rude runes!',
    'Can’t move a toe — good thing my throwing arm works!',
    'Stupid glowing geometry! Hold still, goblins!',
    'Five seconds of staring at menacing stars!',
  ],
  gas_cloud: [
    'Phew! Smells like pickled kiln socks!',
    'Hold your breath—and definitely skip the sparks!',
    'Lovely green fog! Mind the open flames.',
    'Aromatic chaos in a corked bottle!',
  ],
  gas_ignite: [
    'FOOOM! That fog had a temper!',
    'And THAT is why we keep sparks away from fumes!',
    'Spectacular fireball! Zero eyebrows remaining.',
    'Double alchemy! Gas plus flame equals fireworks!',
  ],
  alchemy_craft: [
    'Stir, fizz, cork — good as studio-new!',
    'Fresh from the workbench! Handle recklessly.',
    'Crystal, moss, and a dash of elbow grease!',
    'Refilled the satchel! Back to controlled mayhem.',
  ],
  trap_disarm: [
    'Click! One fewer rude floor surprise.',
    'Warded shut! Smooth sailing ahead.',
    'Hah! Outsmarted a slab of stone.',
    'Trap tamed — spotless craftsmanship!',
  ],
  wall_bounce: [
    'Bank shot off the brickwork!',
    'Geometry! Wait till it lands around the corner.',
    'Boing! Always mind the stone ricochet.',
    'Corner-pocket potion delivery!',
  ],
  portal_near: [
    'Listen… that sanctum hums like singing glass.',
    'The portal calls! Ready for the next floor?',
    'Warm glow ahead — the descent awaits!',
    'Oooh, hear those chimes? Almost through!',
  ],
  boss_spot: [
    'WHOA — that kiln has legs and very big fists!',
    'Meet the Kiln Overseer! Keep moving and lob big!',
    'By the fired heavens, it’s a walking furnace!',
    'Heavy armor, hot temper. Mind the ground slam!',
  ],
  boss_defeated: [
    'KILN COOLED! What a glorious pile of priceless shards!',
    'Timber — er, terracotta avalanche! The Overseer is down!',
    'Out-baked and out-blasted! Shower me in reagents!',
    'Now that’s what I call retiring a furnace!',
  ],
  special_kiln_temper: [
    'Fresh glaze, hotter heart — those flasks sing now!',
    'Proper kiln work! Feel that crisp ceramic bite.',
    'Tempered to perfection! Let’s test it on a goblin.',
    'Hoo-hoo! Master craftsmanship right there.',
  ],
  special_kiln_ignite: [
    'WHOA! Gas in the kiln flue — pure glittering genius!',
    'Slag grate blown clean off! Free iron and aether!',
    'Ha! Never feed a furnace swamp gas unless you want treasure!',
    'Now THAT is how you clean a chimney!',
  ],
  special_well_bless: [
    'Sparkling water and suspiciously generous magic!',
    'Best fifteen gold I ever chucked down a hole!',
    'The well approves of reckless alchemists!',
    'Hoo-hoo! Fresh blessings from the mossy depths!',
  ],
  special_well_curse: [
    'A cheeky curse?! At least it threw coins first!',
    'Well, that escalated splashily — incoming goblins!',
    'Never trust a giggling bucket of glowing water!',
    'Two free goblins and a pocket of gold. Deal!',
  ],
  special_armory_clean: [
    'Untouched powder crates and a shiny ward kit! Immaculate!',
    'Not a single spark near the stash — goblin logistics wept.',
    'Intact armory bonus! Proper delicate alchemy.',
    'Ward kit, iron, and gold — clean sweep!',
  ],
  special_armory_blast: [
    'KA-BLAM! Well, there goes the goblin defense budget!',
    'Scorched stash, free sulfur — I call that a fair trade!',
    'Oops, chain reaction! Mind the flying helmet.',
    'Who stacks blasting powder right beside the clubs?!',
  ],
  special_greenhouse_harvest: [
    'Lush glow-moss and fresh sulfur — straight to the satchel!',
    'Gardening with gentle hands! A rare occasion for me.',
    'Smells like damp clay and dazzling alchemy!',
    'Harvested crisp and un-singed!',
  ],
  special_greenhouse_scorch: [
    'Oops! Roasted the herb garden into crispy kiln-salad!',
    'Ember flasks and delicate ferns do NOT mix!',
    'Well… at least the soot smells faintly minty.',
    'Note to self: skip the fireball in the greenhouse!',
  ],
  special_clockwork_jam: [
    'CLUNK! Silence at last — take that, ticking obelisk!',
    'Jam one brass cog and the whole room politely naps!',
    'Precision sabotage! My favorite clockwork repair.',
    'Stopped on the chime! Smooth sailing across the gears.',
  ],
  special_clockwork_relic: [
    'A gilded clockwork heart! Plus extra bounce in my boots!',
    'Tick-tock treasure! Feeling sturdier already!',
    'Max vitality AND spare flasks — marvelous craftsmanship!',
    'Shiny relic pocketed! The pendulum approves.',
  ],
  special_casino_win: [
    'JACKPOT! Somebody fetch a bigger clay satchel!',
    'Golden sixes! House rules just lost to alchemy!',
    'Coins raining like spring hail — oh, I love dice!',
    'Cha-ching! Never doubt a lucky wizard’s wrist!',
  ],
  special_casino_lose: [
    'Snake eyes?! Who loaded these clay cubes?!',
    'Ah, the house sends its loudest green bouncers!',
    'Gambled twenty gold and won two grumpy goblins!',
    'Note to self: bring weighted flasks next time!',
  ],
  special_orrery_harmonize: [
    'CHIME! Stars aligned, Kiln Overcharged, and two shiny aether shards!',
    'Harmony through selective demolition — my favorite thesis!',
    'Hush now, spinny brass spheres! Thank you for the power boost!',
    'Orrery tuned to perfection! Mind the extra-large explosions!',
  ],
  special_orrery_pulse: [
    'ZAP! Should’ve hopped inside the scroll circle!',
    'Rude planet-rings gluing my boots down!',
    'Time to shatter those humming purple crystals!',
    'Note to self: glowing cyan circle = safe boots!',
  ],
  special_floodgate_drain: [
    'GLUG-GLUG! Sunken treasure peeking through the moss!',
    'Drain the basin, nab the iron, and watch the gas sparks!',
    'Plumbing and alchemy — two proud pillars of wizardry!',
    'One crank of brass and look at that dry treasure bed!',
  ],
  special_floodgate_flood: [
    'WHOOSH! Take a cold bath, fiery kiln vents!',
    'Back to canal mode — cool toes and fresh turquoise sheen.',
    'Sluice wide open! Flame traps hate this one weird trick.',
    'Splash! Nothing beats enchanted municipal plumbing.',
  ],
  // Floor 10 Finale: The Grand Sovereign Kiln & Kiln-King Krag
  floor10_start: [
    'Floor 10 — The Sovereign Kiln! Prepare at the anvil and reclaim my golden relic!',
    'At last! The royal pottery-throne lies just ahead. Temper your flasks wisely!',
  ],
  king_spot: [
    'WHO dares smudge my porcelain throne?! Guards — roast the bearded intruder!',
    'Aha! Little Barnaby comes crawling for his shiny teapot! Come and take it!',
  ],
  king_glaze_hint: [
    'Tough porcelain glaze! Those four glowing Corner Keystones must be powering it!',
    'My flasks bounce off his glaze — shatter those Corner Keystones with Breach [3]!',
  ],
  king_keystone_crack: [
    'MY ROYAL GLAZE! Do you know how long that kiln-bake took?!',
    'STOP demolishing my throne room! My warranty is VOID!',
  ],
  king_phase2: [
    'ENOUGH! Unleash the alchemical tantrum — guards, grab his potions!',
    'You cracked my royal enamel! Let’s see how you dance in molten fire and runes!',
  ],
  king_backdraft: [
    'GAAH! Swamp fumes in my royal furnace! MY CROWN IS SINGED!',
    'A backdraft?! Unfair alchemy! My bellows are coughing smoke!',
  ],
  king_phase3: [
    'MELTDOWN MODE! Catch my bouncing magma orbs, hat-man!',
    'If my Sovereign Crucible goes down, I’m ricocheting the whole throne at you!',
  ],
  king_defeated: [
    'CROWN TOPPLED! And there it gleams — my stolen Golden Crucible Relic!',
    'Sovereign Kiln cooled! Now gently press [F] to claim the relic — NO blasting!',
  ],
  relic_clean: [
    'NOT A SINGLE SCRATCH! My priceless Golden Crucible, safe and sound!',
    'Immaculate recovery! The Pottery Quarter will sing of this day!',
  ],
  relic_blasted: [
    'WAIT — ten floors of goblin mayhem and I VAPORIZED my own golden teapot?!',
    'Oops! Well… it’s technically recovered. In forty-seven glittering pieces!',
  ],
  endless_start: [
    'Overfired Floor {floor}! The kiln burns hotter than ever — onward!',
    'Still hungry for mayhem on Floor {floor}? Let’s see how deep the clay goes!',
  ],
};

const EVENT_THEMES = {
  floor_start: 'alchemist',
  wall_breach: 'alchemist',
  room_demo: 'alchemist',
  chest_clean: 'alchemist',
  chest_blast: 'alchemist',
  heal_drink: 'alchemist',
  heal_pocket: 'alchemist',
  trap_hit: 'alchemist',
  goblin_spot: 'goblin',
  goblin_patrol: 'goblin',
  goblin_panic: 'goblin',
  goblin_throw: 'bomber',
  thief_steal: 'thief',
  thief_flee: 'thief',
  thief_killed: 'alchemist',
  multi_kill: 'alchemist',
  friendly_fire: 'alchemist',
  pentagram_root: 'alchemist',
  gas_cloud: 'alchemist',
  gas_ignite: 'alchemist',
  alchemy_craft: 'alchemist',
  trap_disarm: 'alchemist',
  wall_bounce: 'alchemist',
  portal_near: 'alchemist',
  boss_spot: 'alchemist',
  boss_defeated: 'alchemist',
  special_kiln_temper: 'alchemist',
  special_kiln_ignite: 'alchemist',
  special_well_bless: 'alchemist',
  special_well_curse: 'alchemist',
  special_armory_clean: 'alchemist',
  special_armory_blast: 'alchemist',
  special_greenhouse_harvest: 'alchemist',
  special_greenhouse_scorch: 'alchemist',
  special_clockwork_jam: 'alchemist',
  special_clockwork_relic: 'alchemist',
  special_casino_win: 'alchemist',
  special_casino_lose: 'alchemist',
  special_orrery_harmonize: 'alchemist',
  special_orrery_pulse: 'alchemist',
  special_floodgate_drain: 'alchemist',
  special_floodgate_flood: 'alchemist',
  floor10_start: 'alchemist',
  king_spot: 'king',
  king_glaze_hint: 'alchemist',
  king_keystone_crack: 'king',
  king_phase2: 'king',
  king_backdraft: 'king',
  king_phase3: 'king',
  king_defeated: 'alchemist',
  relic_clean: 'alchemist',
  relic_blasted: 'alchemist',
  endless_start: 'alchemist',
};

const VALID_THEMES = ['alchemist', 'goblin', 'bomber', 'brute', 'thief', 'king'];

const DEFAULT_HEIGHTS = {
  alchemist: 1.55,
  goblin: 1.15,
  bomber: 1.20,
  brute: 1.82,
  thief: 1.28,
  king: 2.65,
};

const HIGH_PRIORITY_EVENTS = new Set([
  'room_demo', 'thief_killed', 'wall_breach', 'floor_start', 'gas_ignite', 'pentagram_root', 'boss_spot', 'boss_defeated', 'special_kiln_temper', 'special_kiln_ignite', 'special_well_bless', 'special_well_curse', 'special_armory_clean', 'special_armory_blast', 'special_greenhouse_harvest', 'special_greenhouse_scorch', 'special_clockwork_jam', 'special_clockwork_relic', 'special_casino_win', 'special_casino_lose', 'special_orrery_harmonize', 'special_orrery_pulse', 'special_floodgate_drain', 'special_floodgate_flood',
  'floor10_start', 'king_spot', 'king_glaze_hint', 'king_keystone_crack', 'king_phase2', 'king_backdraft', 'king_phase3', 'king_defeated', 'relic_clean', 'relic_blasted', 'endless_start',
]);
const MAX_ACTIVE_BUBBLES = 4;
const GLOBAL_COOLDOWN = 1.4;
const SPEAKER_COOLDOWN = 3.2;

export class BanterManager {
  constructor(containerEl, voice = null) {
    this.containerEl = containerEl;
    this.voice = voice;
    this.enabled = true;
    this.visible = true;

    this.bubbles = [];
    this._time = 0;
    this.globalCooldown = 0;
    this._speakerCooldowns = new WeakMap();
    this._eventCooldowns = new Map();
    this._lastLineByEvent = new Map();
    this._projVec = new THREE.Vector3();
    this._nextId = 1;
  }

  setEnabled(bool) {
    this.enabled = Boolean(bool);
    if (!this.enabled) {
      this._removeAllDom();
    }
  }

  setVisible(bool) {
    this.visible = Boolean(bool);
    if (this.containerEl) {
      this.containerEl.style.visibility = this.visible ? '' : 'hidden';
    }
  }

  _removeAllDom() {
    for (let i = 0; i < this.bubbles.length; i++) {
      this.bubbles[i].el.remove();
    }
    this.bubbles.length = 0;
  }

  clear() {
    this._removeAllDom();
    this._time = 0;
    this.globalCooldown = 0;
    this._speakerCooldowns = new WeakMap();
    this._eventCooldowns.clear();
  }

  getActiveCount() {
    return this.bubbles.length;
  }

  _getSpeakerPos(speakerObj, fallbackPos) {
    if (speakerObj) {
      if (Number.isFinite(speakerObj.x) && Number.isFinite(speakerObj.z)) {
        return { x: speakerObj.x, z: speakerObj.z };
      }
      const mp = speakerObj.mesh?.position;
      if (mp && Number.isFinite(mp.x) && Number.isFinite(mp.z)) {
        return { x: mp.x, z: mp.z };
      }
    }
    return fallbackPos || { x: 0, z: 0 };
  }

  _getSpeakerHeight(speakerObj, theme) {
    if (speakerObj && Number.isFinite(speakerObj.height)) return speakerObj.height;
    return DEFAULT_HEIGHTS[theme] ?? 1.4;
  }

  _pickLineEntry(eventKey, context = {}) {
    if (context.text) return { text: String(context.text), index: -1 };
    const lines = BANTER_BANK[eventKey];
    if (!lines || !lines.length) return { text: '', index: -1 };
    const last = this._lastLineByEvent.get(eventKey);
    let idx = Math.floor(Math.random() * lines.length);
    let choice = lines[idx];
    if (lines.length > 1 && choice === last) {
      idx = (idx + 1 + Math.floor(Math.random() * (lines.length - 1))) % lines.length;
      choice = lines[idx];
    }
    this._lastLineByEvent.set(eventKey, choice);
    if (context.floor != null) {
      choice = choice.replace(/\{floor\}/g, String(context.floor));
    }
    return { text: choice, index: idx };
  }

  _pickLine(eventKey, context = {}) {
    return this._pickLineEntry(eventKey, context).text;
  }

  say(speakerObj, text, theme = 'alchemist', opts = {}) {
    const cleanText = String(text || '').trim();
    if (!this.enabled || !this.containerEl || !cleanText) return false;

    const validTheme = VALID_THEMES.includes(theme) ? theme : 'alchemist';

    if (speakerObj) {
      for (let i = this.bubbles.length - 1; i >= 0; i--) {
        if (this.bubbles[i].speakerObj === speakerObj) {
          this.bubbles[i].el.remove();
          this.bubbles.splice(i, 1);
        }
      }
    }

    while (this.bubbles.length >= MAX_ACTIVE_BUBBLES) {
      const oldest = this.bubbles.shift();
      oldest.el.remove();
    }

    const el = document.createElement('div');
    el.className = `speech-bubble bubble-${validTheme}`;
    const span = document.createElement('span');
    span.className = 'bubble-text';
    span.textContent = cleanText;
    const tail = document.createElement('span');
    tail.className = 'bubble-tail';
    el.appendChild(span);
    el.appendChild(tail);
    el.style.opacity = '0';
    el.style.visibility = 'hidden';
    this.containerEl.appendChild(el);

    const fallbackPos = this._getSpeakerPos(speakerObj, opts.worldPos);
    const height = this._getSpeakerHeight(speakerObj, validTheme);
    const duration = Number.isFinite(opts.duration)
      ? opts.duration
      : Math.max(2.2, Math.min(4.6, 1.5 + cleanText.length * 0.045));

    this.bubbles.push({
      id: this._nextId++,
      el,
      speakerObj: speakerObj || null,
      fallbackPos,
      height,
      theme: validTheme,
      age: 0,
      duration,
    });

    if (this.voice && opts.silent !== true) {
      const voiceProfile = opts.voiceProfile || validTheme;
      const priority = Number.isFinite(opts.priority) ? opts.priority : (HIGH_PRIORITY_EVENTS.has(opts.eventKey) ? 3 : 1);
      const speakerId = opts.speakerId ?? speakerObj?.speakerId ?? speakerObj?.id ?? null;
      const clipKey = opts.clipKey || null;
      this.voice.speak(cleanText, voiceProfile, { priority, onEnd: opts.onEnd, speakerId, clipKey });
    }

    return true;
  }

  trigger(eventKey, speakerObj, context = {}) {
    if (!this.enabled || !BANTER_BANK[eventKey]) return false;

    const isHigh = HIGH_PRIORITY_EVENTS.has(eventKey);

    if (!isHigh && this.globalCooldown > 0) return false;

    if (speakerObj && typeof speakerObj === 'object') {
      const lastSpoke = this._speakerCooldowns.get(speakerObj);
      const minGap = isHigh ? 0.55 : SPEAKER_COOLDOWN;
      if (lastSpoke !== undefined && this._time - lastSpoke < minGap) {
        return false;
      }
    } else if (!isHigh) {
      const lastEvent = this._eventCooldowns.get(eventKey);
      if (lastEvent !== undefined && this._time - lastEvent < SPEAKER_COOLDOWN) {
        return false;
      }
    }

    let theme = context.theme || EVENT_THEMES[eventKey] || 'alchemist';
    if (theme === 'goblin' || theme === 'bomber') {
      if (speakerObj?.type === 'goblin_brute' || context.isBrute) theme = 'brute';
      else if (speakerObj?.type === 'goblin_bomber') theme = 'bomber';
    }

    const { text: line, index: lineIndex } = this._pickLineEntry(eventKey, context);
    if (!line) return false;

    const clipKey = lineIndex >= 0 ? `${eventKey}_${lineIndex}` : null;
    const ok = this.say(speakerObj, line, theme, {
      eventKey,
      clipKey,
      priority: isHigh ? 3 : 1,
      voiceProfile: context.voiceProfile || theme,
      speakerId: context.speakerId ?? speakerObj?.speakerId ?? speakerObj?.id ?? null,
      worldPos: context.worldPos,
      silent: context.silent,
      duration: context.duration,
    });

    if (ok) {
      this.globalCooldown = isHigh ? Math.max(this.globalCooldown, 0.7) : GLOBAL_COOLDOWN;
      if (speakerObj && typeof speakerObj === 'object') {
        this._speakerCooldowns.set(speakerObj, this._time);
      }
      this._eventCooldowns.set(eventKey, this._time);
    }

    return ok;
  }

  update(dt, camera) {
    const step = Number.isFinite(dt) ? Math.max(0, dt) : 0;
    this._time += step;
    if (this.globalCooldown > 0) {
      this.globalCooldown = Math.max(0, this.globalCooldown - step);
    }

    const modalOpen = typeof document !== 'undefined' && document.body?.classList?.contains('modal-open');
    if (this.containerEl) {
      this.containerEl.style.visibility = (this.visible && !modalOpen) ? '' : 'hidden';
    }
    if (!this.visible || modalOpen || !this.bubbles.length || !camera) return;

    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 720;
    const padX = 124;
    const topPad = 122;
    const bottomPad = 104;

    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      const b = this.bubbles[i];
      b.age += step;
      if (b.age >= b.duration) {
        b.el.remove();
        this.bubbles.splice(i, 1);
        continue;
      }

      const pos = this._getSpeakerPos(b.speakerObj, b.fallbackPos);
      b.fallbackPos = pos;

      this._projVec.set(pos.x, b.height + 0.55, pos.z);
      this._projVec.project(camera);

      if (this._projVec.z > 1 || this._projVec.z < -1) {
        b.el.style.visibility = 'hidden';
        b.el.style.opacity = '0';
        continue;
      }

      let sx = (this._projVec.x * 0.5 + 0.5) * vw;
      let sy = (-this._projVec.y * 0.5 + 0.5) * vh;

      sx = Math.max(padX, Math.min(vw - padX, sx));
      sy = Math.max(topPad, Math.min(vh - bottomPad, sy));

      let alpha = 1;
      let scale = 1;
      if (b.age < 0.16) {
        const t = b.age / 0.16;
        alpha = Math.min(1, t * 1.15);
        scale = 0.72 + Math.sin(t * Math.PI * 0.65) * 0.34;
      } else if (b.duration - b.age < 0.36) {
        const t = Math.max(0, (b.duration - b.age) / 0.36);
        alpha = t;
        scale = 0.92 + t * 0.08;
      }

      b.el.style.visibility = 'visible';
      b.el.style.left = `${sx.toFixed(1)}px`;
      b.el.style.top = `${sy.toFixed(1)}px`;
      b.el.style.opacity = alpha.toFixed(3);
      b.el.style.transform = `translate(-50%, -100%) scale(${scale.toFixed(3)})`;
    }
  }
}
