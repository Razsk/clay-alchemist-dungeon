import test from 'node:test';
import assert from 'node:assert/strict';
import { generateWfcFloor } from '../src/game/wfcDungeon.js';
import {
  TILE_SIZE,
  DungeonNavigator,
  normalizeAngle,
} from '../src/game/goblinNavigation.js';
import {
  GOBLIN_ROLE_CONFIG,
  initGoblinAIState,
  updateGoblinMovement,
  updateThiefMovement,
  updateBossPathing,
} from '../src/game/goblinAI.js';

function makeWorldHelpers(W, H) {
  return {
    toWorld: (tx, tz) => ({
      x: (tx - W / 2 + 0.5) * TILE_SIZE,
      z: (tz - H / 2 + 0.5) * TILE_SIZE,
    }),
    toTile: (x, z) => ({
      tx: Math.floor(x / TILE_SIZE + W / 2),
      tz: Math.floor(z / TILE_SIZE + H / 2),
    }),
  };
}

/**
 * Minimal pure-JS Dungeon mock matching DungeonBuilder's collision & projectile LOS contract.
 */
function makeDungeonFromLayout(layout) {
  const { W, H, tiles, toWorld } = layout;
  const colliders = [];
  const crackedWalls = [];
  const keystones = [];

  for (const pl of (layout.pillars || [])) {
    const p = toWorld(pl.tx, pl.tz);
    colliders.push({ x: p.x, z: p.z, hx: 0.45, hz: 0.45, active: true, kind: 'pillar' });
  }
  for (const cw of (layout.crackedWalls || [])) {
    const p = toWorld(cw.tx, cw.tz);
    const orient = cw.orient === 'ew' ? 'ew' : 'ns';
    const rec = {
      x: p.x, z: p.z, tx: cw.tx, tz: cw.tz, orient,
      hp: 45, maxHp: 45, radius: 1.05, destroyed: false, collider: null,
    };
    rec.collider = {
      x: p.x, z: p.z,
      hx: orient === 'ew' ? 0.38 : TILE_SIZE * 0.5,
      hz: orient === 'ew' ? TILE_SIZE * 0.5 : 0.38,
      active: true, kind: 'cracked_wall', ref: rec,
    };
    colliders.push(rec.collider);
    crackedWalls.push(rec);
  }
  for (const ks of (layout.keystones || [])) {
    const p = toWorld(ks.tx, ks.tz);
    const rec = {
      x: p.x, z: p.z, tx: ks.tx, tz: ks.tz,
      hp: 55, maxHp: 55, radius: 0.62, destroyed: false, collider: null,
    };
    rec.collider = { x: p.x, z: p.z, hx: 0.48, hz: 0.48, active: true, kind: 'keystone', ref: rec };
    colliders.push(rec.collider);
    keystones.push(rec);
  }

  const dungeon = {
    layout,
    colliders,
    crackedWalls,
    keystones,
    resolveCircleCollision(x, z, radius) {
      let rx = x;
      let rz = z;
      for (const c of colliders) {
        if (!c.active) continue;
        const cx = Math.max(c.x - c.hx, Math.min(rx, c.x + c.hx));
        const cz = Math.max(c.z - c.hz, Math.min(rz, c.z + c.hz));
        const dx = rx - cx;
        const dz = rz - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 < radius * radius) {
          const d = Math.sqrt(d2);
          if (d > 1e-4) {
            rx += (dx / d) * (radius - d);
            rz += (dz / d) * (radius - d);
          } else {
            const penX = c.hx + radius - Math.abs(rx - c.x);
            const penZ = c.hz + radius - Math.abs(rz - c.z);
            if (penX < penZ) rx += rx >= c.x ? penX : -penX;
            else rz += rz >= c.z ? penZ : -penZ;
          }
        }
      }
      const tx = Math.floor(rx / TILE_SIZE + W / 2);
      const tz = Math.floor(rz / TILE_SIZE + H / 2);
      if (tz < 0 || tz >= H || tx < 0 || tx >= W || tiles[tz][tx] === 0) {
        let bestX = rx;
        let bestZ = rz;
        let bestD2 = Infinity;
        for (let oz = -1; oz <= 1; oz++) {
          for (let ox = -1; ox <= 1; ox++) {
            const nx = tx + ox;
            const nz = tz + oz;
            if (nz >= 0 && nz < H && nx >= 0 && nx < W && tiles[nz][nx] > 0) {
              const c = toWorld(nx, nz);
              const px = Math.max(c.x - TILE_SIZE * 0.42, Math.min(rx, c.x + TILE_SIZE * 0.42));
              const pz = Math.max(c.z - TILE_SIZE * 0.42, Math.min(rz, c.z + TILE_SIZE * 0.42));
              const d2 = (px - rx) ** 2 + (pz - rz) ** 2;
              if (d2 < bestD2) {
                bestD2 = d2;
                bestX = px;
                bestZ = pz;
              }
            }
          }
        }
        if (bestD2 < Infinity) {
          rx = bestX;
          rz = bestZ;
        }
      }
      return { x: rx, z: rz };
    },
    testProjectileWallHit(prevX, prevZ, nextX, nextZ, radius = 0.16) {
      const dx = nextX - prevX;
      const dz = nextZ - prevZ;
      for (const c of colliders) {
        if (!c.active) continue;
        if (c.kind !== 'wall' && c.kind !== 'cracked_wall' && c.kind !== 'pillar' && c.kind !== 'keystone') continue;
        const ex = c.hx + radius;
        const ez = c.hz + radius;
        const minX = c.x - ex;
        const maxX = c.x + ex;
        const minZ = c.z - ez;
        const maxZ = c.z + ez;
        let txMin = -Infinity;
        let txMax = Infinity;
        if (Math.abs(dx) < 1e-8) {
          if (prevX < minX || prevX > maxX) continue;
        } else {
          const t1 = (minX - prevX) / dx;
          const t2 = (maxX - prevX) / dx;
          txMin = Math.min(t1, t2);
          txMax = Math.max(t1, t2);
        }
        let tzMin = -Infinity;
        let tzMax = Infinity;
        if (Math.abs(dz) < 1e-8) {
          if (prevZ < minZ || prevZ > maxZ) continue;
        } else {
          const t1 = (minZ - prevZ) / dz;
          const t2 = (maxZ - prevZ) / dz;
          tzMin = Math.min(t1, t2);
          tzMax = Math.max(t1, t2);
        }
        const tEnter = Math.max(txMin, tzMin);
        const tExit = Math.min(txMax, tzMax);
        if (tEnter <= tExit && tExit >= 0 && tEnter <= 1) {
          return { hit: true, x: prevX + dx * Math.max(0, tEnter), z: prevZ + dz * Math.max(0, tEnter), kind: c.kind };
        }
      }
      // Check void tile steps
      const dist = Math.hypot(dx, dz);
      const steps = Math.max(1, Math.ceil(dist / 0.35));
      for (let s = 1; s <= steps; s++) {
        const sx = prevX + dx * (s / steps);
        const sz = prevZ + dz * (s / steps);
        const tx = Math.floor(sx / TILE_SIZE + W / 2);
        const tz = Math.floor(sz / TILE_SIZE + H / 2);
        if (tz < 0 || tz >= H || tx < 0 || tx >= W || tiles[tz][tx] === 0) {
          return { hit: true, x: sx, z: sz, kind: 'wall' };
        }
      }
      return { hit: false };
    },
  };
  return dungeon;
}

function makeGridLayout(asciiRows) {
  const H = asciiRows.length;
  const W = asciiRows[0].length;
  const tiles = asciiRows.map((row) => Array.from(row).map((ch) => (ch === '#' ? 0 : (ch === 'S' ? 3 : 1))));
  const { toWorld } = makeWorldHelpers(W, H);
  return { W, H, tiles, toWorld, pillars: [], crackedWalls: [], keystones: [] };
}

function makeCtx(dungeon, entities, navigator, hooks = {}) {
  return {
    navigator,
    dungeon,
    entities,
    traps: {
      getSpeedMultiplier: () => 1.0,
    },
    gasSlowAt: () => 1.0,
    onAlert: (g) => {
      g.aiState = 'chase';
      g.loseSightTimer = 0;
    },
    onPanicBanter: hooks.onPanicBanter || (() => {}),
    onPatrolBanter: () => {},
    onBomberThrow: hooks.onBomberThrow || (() => {}),
    onMeleeHit: hooks.onMeleeHit || (() => {}),
    onBruteWindup: hooks.onBruteWindup || (() => {}),
    onBruteChargeStart: hooks.onBruteChargeStart || (() => {}),
    onThiefFleeBanter: () => {},
    onThiefSteal: hooks.onThiefSteal || (() => {}),
  };
}

function resolveProps(x, z, r, entities) {
  let rx = x;
  let rz = z;
  for (const list of [entities.chests, entities.blockers, entities.tables]) {
    for (const obj of (list || [])) {
      const dx = rx - obj.x;
      const dz = rz - obj.z;
      const minD = r + obj.radius;
      const d2 = dx * dx + dz * dz;
      if (d2 < minD * minD) {
        const d = Math.sqrt(d2);
        if (d > 1e-4) {
          rx += (dx / d) * (minD - d);
          rz += (dz / d) * (minD - d);
        } else {
          rx += minD;
        }
      }
    }
  }
  return { x: rx, z: rz };
}

function makeEntity(type, x, z, id = 1, patrol = null) {
  const cfg = GOBLIN_ROLE_CONFIG[type] || GOBLIN_ROLE_CONFIG.goblin_grunt;
  const e = {
    speakerId: id,
    type,
    isThief: type === 'goblin_thief',
    x, z,
    homeX: x, homeZ: z,
    radius: type === 'goblin_brute' ? 0.52 : 0.36,
    speed: cfg.speed,
    facing: 0,
    phase: 0,
    attackCooldown: 0,
    meleeAnimCooldown: 0,
    hurtTimer: 0,
    rootedTimer: 0,
    vx: 0, vz: 0,
    dead: false,
    active: true,
    aiState: 'chase',
    patrol: patrol || [{ x, z }],
    patrolIdx: 0,
    waitTimer: 0,
    loseSightTimer: 0,
    alertTimer: 0,
    hopTimer: 0,
    panicCooldown: 0,
    patrolBanterTimer: 10,
    fleeCooldown: 0,
    stolenLoot: [],
    animator: { triggerAttack: () => {} },
  };
  return initGoblinAIState(e);
}

const TEST_SEEDS = ['kiln-101', 'amber-202', 'moss-303', 'vault-404', 'hearth-505'];

test('WFC multi-seed A* navigation: spawn->exit, no corner cutting, props avoided, secret wall breach unlocks path', () => {
  for (const seed of TEST_SEEDS) {
    const layout = generateWfcFloor(1, seed);
    const dungeon = makeDungeonFromLayout(layout);
    const entities = {
      chests: (layout.chests || []).map((c) => ({ ...layout.toWorld(c.tx, c.tz), radius: 0.54 })),
      blockers: (layout.blockers || []).map((b) => ({ ...layout.toWorld(b.tx, b.tz), radius: b.type === 'brazier' ? 0.48 : 0.72 })),
      tables: (layout.tables || []).map((t) => ({ ...layout.toWorld(t.tx, t.tz), radius: 0.72 })),
      traps: { traps: (layout.traps || []).map((t) => ({ ...layout.toWorld(t.tx, t.tz), type: t.type, state: 'armed', disarmed: false, disabledTimer: 0 })) },
      gasClouds: [],
    };
    const nav = new DungeonNavigator();
    nav.sync(dungeon, entities);

    const start = layout.toWorld(layout.playerSpawn.tx, layout.playerSpawn.tz);
    const exit = layout.toWorld(layout.exitTile.tx, layout.exitTile.tz);
    const path = nav.findPath(start.x, start.z, exit.x, exit.z, { hazardWeight: 0.8 });

    assert.ok(path.length > 0, `seed=${seed}: spawn->exit path must exist`);
    // Verify every step is walkable and no diagonal cuts a solid/prop corner
    let prev = layout.playerSpawn;
    for (const wp of path) {
      assert.ok(nav.isTileWalkable(wp.tx, wp.tz), `seed=${seed}: waypoint (${wp.tx},${wp.tz}) must be walkable`);
      const dx = wp.tx - prev.tx;
      const dz = wp.tz - prev.tz;
      if (Math.abs(dx) === 1 && Math.abs(dz) === 1) {
        assert.ok(
          nav.isTileClear(prev.tx + dx, prev.tz) && nav.isTileClear(prev.tx, prev.tz + dz),
          `seed=${seed}: diagonal cut corner at (${prev.tx},${prev.tz})->(${wp.tx},${wp.tz})`,
        );
      }
      prev = wp;
    }

    // Secret vault breach test: intact cracked wall blocks path, destroying it bumps topologyVersion and opens path
    const cw = dungeon.crackedWalls[0];
    if (cw) {
      const secretRoom = layout.rooms.find((r) => r.secret);
      if (secretRoom) {
        const sc = layout.toWorld(secretRoom.x0 + 1, secretRoom.z0 + 1);
        // Find intact cracked wall attached to this secret room
        const attached = dungeon.crackedWalls.find((w) => {
          const orig = layout.crackedWalls.find((lc) => lc.tx === w.tx && lc.tz === w.tz);
          return orig && orig.roomPair?.includes(secretRoom.id);
        });
        if (attached) {
          const blockedPath = nav.findPath(start.x, start.z, sc.x, sc.z, { hazardWeight: 0.5 });
          assert.equal(blockedPath.length, 0, `seed=${seed}: secret vault must be unreachable before breach`);
          const verBefore = nav.topologyVersion;
          attached.destroyed = true;
          attached.collider.active = false;
          nav.sync(dungeon, entities);
          assert.ok(nav.topologyVersion > verBefore, `seed=${seed}: topologyVersion must bump on wall breach`);
          const openPath = nav.findPath(start.x, start.z, sc.x, sc.z, { hazardWeight: 0.5 });
          assert.ok(openPath.length > 0, `seed=${seed}: secret vault must be reachable after breach`);
        }
      }
    }
  }
});

test('Role-weighted hazard avoidance: Thief & Bomber detour around traps/gas while Brute marches short lane', () => {
  // 9x5 two-lane chamber: direct middle lane (z=2) has traps + gas; safe top lane (z=0) is 2 tiles longer
  const layout = makeGridLayout([
    '.........',
    '.#######.',
    '.........',
    '.#######.',
    '.........',
  ]);
  const dungeon = makeDungeonFromLayout(layout);
  const midTrap1 = layout.toWorld(3, 2);
  const midTrap2 = layout.toWorld(5, 2);
  const entities = {
    chests: [], blockers: [], tables: [],
    traps: {
      traps: [
        { x: midTrap1.x, z: midTrap1.z, type: 'spikes', state: 'armed', disarmed: false, disabledTimer: 0 },
        { x: midTrap2.x, z: midTrap2.z, type: 'goo', state: 'active', disarmed: false, disabledTimer: 0 },
      ],
    },
    gasClouds: [],
  };
  const nav = new DungeonNavigator();
  nav.sync(dungeon, entities);

  const s = layout.toWorld(0, 2);
  const g = layout.toWorld(8, 2);

  const thiefPath = nav.findPath(s.x, s.z, g.x, g.z, { hazardWeight: GOBLIN_ROLE_CONFIG.goblin_thief.hazardWeight });
  const bomberPath = nav.findPath(s.x, s.z, g.x, g.z, { hazardWeight: GOBLIN_ROLE_CONFIG.goblin_bomber.hazardWeight });
  const brutePath = nav.findPath(s.x, s.z, g.x, g.z, { hazardWeight: GOBLIN_ROLE_CONFIG.goblin_brute.hazardWeight });

  assert.ok(thiefPath.length > 0 && bomberPath.length > 0 && brutePath.length > 0);
  const usesHazardLane = (p) => p.some((wp) => wp.tz === 2 && wp.tx >= 2 && wp.tx <= 6);
  assert.equal(usesHazardLane(thiefPath), false, 'Thief should detour around heavy trap/gas lane');
  assert.equal(usesHazardLane(bomberPath), false, 'Bomber should detour around heavy trap/gas lane');
  assert.equal(usesHazardLane(brutePath), true, 'Brute should take shorter direct lane despite traps');
});

test('Grunt role: flanking, pack separation, close-range lunge, and walkable potion dodge', () => {
  const layout = makeGridLayout([
    '.........',
    '.........',
    '.........',
    '.........',
    '.........',
    '.........',
    '.........',
  ]);
  const dungeon = makeDungeonFromLayout(layout);
  const player = { x: 0, z: 0, vx: 0, vz: 0, radius: 0.42 };
  const g1 = makeEntity('goblin_grunt', -4.2, -0.2, 1);
  const g2 = makeEntity('goblin_grunt', -4.2, 0.2, 2);
  const g3 = makeEntity('goblin_grunt', -4.5, 0.0, 3);
  const entities = { chests: [], blockers: [], tables: [], traps: { traps: [] }, gasClouds: [], goblins: [g1, g2, g3], projectiles: [], loot: [] };
  const nav = new DungeonNavigator();
  nav.sync(dungeon, entities);
  const ctx = makeCtx(dungeon, entities, nav);

  let sawFlank = false;
  let sawLunge = false;
  let minPairDist = Infinity;

  const dt = 1 / 60;
  for (let i = 0; i < 150; i++) {
    nav.sync(dungeon, entities);
    for (const g of entities.goblins) {
      const r = updateGoblinMovement(g, player, ctx, dt, i * dt);
      if (g.subState === 'flank') sawFlank = true;
      if (g.subState === 'lunge') sawLunge = true;
      const next = dungeon.resolveCircleCollision(g.x + r.moveX * dt, g.z + r.moveZ * dt, g.radius);
      g.x = next.x;
      g.z = next.z;
    }
    if (i > 12) {
      for (let a = 0; a < 3; a++) {
        for (let b = a + 1; b < 3; b++) {
          const d = Math.hypot(entities.goblins[a].x - entities.goblins[b].x, entities.goblins[a].z - entities.goblins[b].z);
          if (d < minPairDist) minPairDist = d;
        }
      }
    }
  }
  assert.ok(sawFlank, 'Grunt should flank off-axis when closing in open space');
  assert.ok(sawLunge, 'Grunt should trigger close-range dart lunge');
  assert.ok(minPairDist > 0.35, `3 chasing grunts should maintain separation (minPairDist=${minPairDist.toFixed(3)})`);

  // Walkable potion dodge test (wall along south edge)
  const dodgeG = makeEntity('goblin_grunt', 0, 5.2, 4);
  entities.goblins = [dodgeG];
  entities.projectiles = [{ x: 0, y: 1.0, z: 4.2, ex: 0, ez: 5.0, isEnemy: false, spec: { radius: 2.5 } }];
  nav.sync(dungeon, entities);
  const dRes = updateGoblinMovement(dodgeG, player, ctx, dt, 0);
  assert.equal(dodgeG.subState, 'dodge', 'Grunt should dodge incoming player flask');
  const nextTile = nav.worldToTile(dodgeG.x + dRes.moveX * 0.35, dodgeG.z + dRes.moveZ * 0.35);
  assert.ok(nav.isTileWalkable(nextTile.tx, nextTile.tz), 'Grunt dodge direction must stay on walkable floor');
});

test('Bomber role: kites when player < 3.8m, strafes with LOS, never throws through walls, repositions for LOS', () => {
  const openLayout = makeGridLayout([
    '...........',
    '...........',
    '...........',
    '...........',
    '...........',
    '...........',
    '...........',
  ]);
  const openDungeon = makeDungeonFromLayout(openLayout);
  const player = { x: 0, z: 0, vx: 0, vz: 0, radius: 0.42 };
  const bomber = makeEntity('goblin_bomber', 2.4, 0, 10);
  const entities = { chests: [], blockers: [], tables: [], traps: { traps: [] }, gasClouds: [], goblins: [bomber], projectiles: [], loot: [] };
  const nav = new DungeonNavigator();
  nav.sync(openDungeon, entities);
  let throws = 0;
  const ctx = makeCtx(openDungeon, entities, nav, { onBomberThrow: () => { throws++; } });

  let sawKite = false;
  let sawStrafe = false;
  const dt = 1 / 60;
  for (let i = 0; i < 180; i++) {
    bomber.attackCooldown = Math.max(0, bomber.attackCooldown - dt);
    const r = updateGoblinMovement(bomber, player, ctx, dt, i * dt);
    if (bomber.subState === 'kite') sawKite = true;
    if (bomber.subState === 'strafe') sawStrafe = true;
    const next = openDungeon.resolveCircleCollision(bomber.x + r.moveX * dt, bomber.z + r.moveZ * dt, bomber.radius);
    bomber.x = next.x;
    bomber.z = next.z;
  }
  const finalDist = Math.hypot(bomber.x - player.x, bomber.z - player.z);
  assert.ok(sawKite, 'Bomber must kite when player starts at 2.4m');
  assert.ok(finalDist >= 3.8, `Bomber must retreat out of melee range (finalDist=${finalDist.toFixed(2)})`);
  assert.ok(sawStrafe, 'Bomber should strafe inside sweet spot');
  assert.ok(throws >= 1, 'Bomber should throw when LOS is clear');

  // Blocked LOS test: wall between Bomber and player -> NEVER throws, repositions to vantage tile!
  const wallLayout = makeGridLayout([
    '.......',
    '..###..',
    '.......',
    '.......',
    '.......',
  ]);
  const wallDungeon = makeDungeonFromLayout(wallLayout);
  const wPlayer = wallLayout.toWorld(3, 0);
  const wBomber = wallLayout.toWorld(3, 2);
  const blockedBomber = makeEntity('goblin_bomber', wBomber.x, wBomber.z, 11);
  const wEntities = { chests: [], blockers: [], tables: [], traps: { traps: [] }, gasClouds: [], goblins: [blockedBomber], projectiles: [], loot: [] };
  nav.sync(wallDungeon, wEntities);
  let blockedThrows = 0;
  const wCtx = makeCtx(wallDungeon, wEntities, nav, { onBomberThrow: () => { blockedThrows++; } });

  // First tick: blocked by wall -> must NOT throw, must enter reposition
  blockedBomber.attackCooldown = 0;
  updateGoblinMovement(blockedBomber, { ...wPlayer, vx: 0, vz: 0, radius: 0.42 }, wCtx, dt, 0);
  assert.equal(blockedThrows, 0, 'Bomber must NEVER throw through a wall');
  assert.equal(blockedBomber.subState, 'reposition', 'Bomber should reposition to vantage tile when LOS blocked');

  // Run up to 3.5s until Bomber peeks around the wall and acquires LOS to throw
  for (let i = 1; i < 210; i++) {
    blockedBomber.attackCooldown = Math.max(0, blockedBomber.attackCooldown - dt);
    const r = updateGoblinMovement(blockedBomber, { ...wPlayer, vx: 0, vz: 0, radius: 0.42 }, wCtx, dt, i * dt);
    const next = wallDungeon.resolveCircleCollision(blockedBomber.x + r.moveX * dt, blockedBomber.z + r.moveZ * dt, blockedBomber.radius);
    blockedBomber.x = next.x;
    blockedBomber.z = next.z;
    if (blockedThrows > 0) break;
  }
  assert.ok(blockedThrows >= 1, 'Bomber should peek around wall via vantage tile and eventually throw');
});

test('Brute role: weighty turn rate, heavy inertia, bull-rush sequence, ignores potions, 1-tile corridor navigation', () => {
  const layout = makeGridLayout([
    '...........',
    '...........',
    '...........',
    '...........',
  ]);
  const dungeon = makeDungeonFromLayout(layout);
  const brute = makeEntity('goblin_brute', -4.0, 0, 20);
  brute.facing = -Math.PI * 0.5; // facing away from player (+X)
  brute.chargeCooldown = 0.0;
  const player = { x: 2.0, z: 0, vx: 0, vz: 0, radius: 0.42 };
  const entities = {
    chests: [], blockers: [], tables: [], traps: { traps: [] }, gasClouds: [],
    goblins: [brute],
    projectiles: [{ x: -3.2, y: 0.8, z: 0, ex: -3.5, ez: 0, isEnemy: false, spec: { radius: 2.5 } }],
    loot: [],
  };
  const nav = new DungeonNavigator();
  nav.sync(dungeon, entities);
  let windupSeen = false;
  let chargeSeen = false;
  const ctx = makeCtx(dungeon, entities, nav, {
    onBruteWindup: () => { windupSeen = true; },
    onBruteChargeStart: () => { chargeSeen = true; },
  });

  const dt = 1 / 60;
  // First frame: must NOT panic-dodge potions and must NOT snap 180deg in one frame
  const startFacing = brute.facing;
  const r0 = updateGoblinMovement(brute, player, ctx, dt, 0);
  assert.notEqual(brute.subState, 'dodge', 'Brute must be fearless and ignore incoming player potions');
  assert.ok(Math.abs(normalizeAngle(r0.facing - startFacing)) < 0.25, 'Brute turn rate must be weighty, not instant snap');
  assert.ok(windupSeen, 'Brute should trigger windup down clear lane');

  // Step through windup -> charge -> recover
  let sawRecover = false;
  let maxChargeSpd = 0;
  for (let i = 1; i < 180; i++) {
    const r = updateGoblinMovement(brute, player, ctx, dt, i * dt);
    if (r.charging) {
      chargeSeen = true;
      maxChargeSpd = Math.max(maxChargeSpd, Math.hypot(r.moveX, r.moveZ));
    }
    if (brute.chargePhase === 'recover') sawRecover = true;
    const next = dungeon.resolveCircleCollision(brute.x + r.moveX * dt, brute.z + r.moveZ * dt, brute.radius);
    brute.x = next.x;
    brute.z = next.z;
    // Keep player just ahead/side so Brute completes full rush
    player.z = 2.0;
    if (sawRecover) break;
  }
  assert.ok(chargeSeen && sawRecover, 'Brute should execute full windup -> charge -> recover sequence');
  assert.ok(maxChargeSpd > brute.speed * 1.7, `Brute bull-rush speed should surge (got ${maxChargeSpd.toFixed(2)})`);

  // 1-tile corridor navigation with radius = 0.52
  const corrLayout = makeGridLayout([
    '####.###',
    '####.###',
    '........',
    '#.######',
  ]);
  const corrDungeon = makeDungeonFromLayout(corrLayout);
  const cStart = corrLayout.toWorld(1, 3);
  const cGoal = corrLayout.toWorld(4, 0);
  const corrBrute = makeEntity('goblin_brute', cStart.x, cStart.z, 21);
  corrBrute.chargeCooldown = 99;
  const cEntities = { chests: [], blockers: [], tables: [], traps: { traps: [] }, gasClouds: [], goblins: [corrBrute], projectiles: [], loot: [] };
  nav.sync(corrDungeon, cEntities);
  const cCtx = makeCtx(corrDungeon, cEntities, nav);
  for (let i = 0; i < 360; i++) {
    const r = updateGoblinMovement(corrBrute, { ...cGoal, vx: 0, vz: 0, radius: 0.42 }, cCtx, dt, i * dt);
    const next = corrDungeon.resolveCircleCollision(corrBrute.x + r.moveX * dt, corrBrute.z + r.moveZ * dt, corrBrute.radius);
    corrBrute.x = next.x;
    corrBrute.z = next.z;
    if (Math.hypot(corrBrute.x - cGoal.x, corrBrute.z - cGoal.z) < 1.0) break;
  }
  assert.ok(
    Math.hypot(corrBrute.x - cGoal.x, corrBrute.z - cGoal.z) < 1.5,
    `Brute should cleanly traverse 1-tile corridor & turn (end dist=${Math.hypot(corrBrute.x - cGoal.x, corrBrute.z - cGoal.z).toFixed(2)})`,
  );
});

test('Thief role: escapes room through doorway instead of cornering, snatches loot across rooms via A*, dodges potions', () => {
  // Room on left (x=0..3, z=0..4), 1-tile doorway at (4,2) leading to open hall on right
  const layout = makeGridLayout([
    '....#....',
    '....#....',
    '.........',
    '....#....',
    '....#....',
  ]);
  const dungeon = makeDungeonFromLayout(layout);
  const thStart = layout.toWorld(2, 2);
  const thief = makeEntity('goblin_thief', thStart.x, thStart.z, 99);
  const player = { ...layout.toWorld(1, 2), vx: 0, vz: 0, radius: 0.42 };
  const entities = { chests: [], blockers: [], tables: [], traps: { traps: [] }, gasClouds: [], goblins: [], thief, projectiles: [], loot: [] };
  const nav = new DungeonNavigator();
  nav.sync(dungeon, entities);
  let stolenCount = 0;
  const ctx = makeCtx(dungeon, entities, nav, {
    onThiefSteal: (_th, idx) => {
      entities.loot.splice(idx, 1);
      stolenCount++;
    },
  });

  const dt = 1 / 60;
  // Player chases Thief from west -> Thief should flee east through doorway (tx >= 5), NOT trap self in west corner!
  for (let i = 0; i < 150; i++) {
    const r = updateThiefMovement(thief, player, ctx, dt, i * dt);
    const next = dungeon.resolveCircleCollision(thief.x + r.moveX * dt, thief.z + r.moveZ * dt, thief.radius);
    thief.x = next.x;
    thief.z = next.z;
    // Slowly advance player toward doorway too
    if (player.x < layout.toWorld(2, 2).x) player.x += 1.5 * dt;
  }
  const endTile = nav.worldToTile(thief.x, thief.z);
  assert.ok(endTile.tx >= 5, `Thief should escape through doorway into open hall (ended at tx=${endTile.tx}, tz=${endTile.tz})`);

  // Cross-room A* loot snatch test
  const farPlayer = { ...layout.toWorld(8, 4), vx: 0, vz: 0, radius: 0.42 };
  const coinPos = layout.toWorld(1, 4);
  entities.loot.push({ x: coinPos.x, z: coinPos.z, kind: 'coin', value: 10, age: 1.0 });
  thief.x = layout.toWorld(7, 0).x;
  thief.z = layout.toWorld(7, 0).z;
  thief.escapeTarget = null;
  thief.path = [];
  for (let i = 0; i < 360; i++) {
    const r = updateThiefMovement(thief, farPlayer, ctx, dt, i * dt);
    const next = dungeon.resolveCircleCollision(thief.x + r.moveX * dt, thief.z + r.moveZ * dt, thief.radius);
    thief.x = next.x;
    thief.z = next.z;
    if (stolenCount > 0) break;
  }
  assert.equal(stolenCount, 1, 'Thief should route across rooms via A* and snatch dropped coin');

  // Potion dodge test
  entities.projectiles = [{ x: thief.x, y: 1.0, z: thief.z, ex: thief.x, ez: thief.z, isEnemy: false, spec: { radius: 2.5 } }];
  updateThiefMovement(thief, farPlayer, ctx, dt, 1.0);
  assert.equal(thief.aiState, 'dodge', 'Thief should dodge incoming player potion');
});

test('Full-floor 10s 60Hz stress simulation across 5 WFC seeds: zero NaN, all stay walkable, zero stalls', () => {
  const dt = 1 / 60;
  for (const seed of TEST_SEEDS) {
    const layout = generateWfcFloor(1, seed);
    const dungeon = makeDungeonFromLayout(layout);
    const entities = {
      chests: (layout.chests || []).map((c) => ({ ...layout.toWorld(c.tx, c.tz), radius: 0.54 })),
      blockers: (layout.blockers || []).map((b) => ({ ...layout.toWorld(b.tx, b.tz), radius: b.type === 'brazier' ? 0.48 : 0.72 })),
      tables: (layout.tables || []).map((t) => ({ ...layout.toWorld(t.tx, t.tz), radius: 0.72 })),
      traps: { traps: (layout.traps || []).map((t) => ({ ...layout.toWorld(t.tx, t.tz), type: t.type, state: 'armed', disarmed: false, disabledTimer: 0 })) },
      gasClouds: [],
      projectiles: [],
      loot: [],
      goblins: [],
      thief: null,
      boss: null,
    };

    const gobs = (layout.goblins || []).map((g, idx) => {
      const p = layout.toWorld(g.tx, g.tz);
      const pat = (g.patrol || []).map((pt) => layout.toWorld(pt.tx, pt.tz));
      const e = makeEntity(g.type, p.x, p.z, idx + 1, pat);
      e.aiState = idx % 2 === 0 ? 'chase' : 'patrol';
      return e;
    });
    entities.goblins = gobs;
    if (layout.thief) {
      const tp = layout.toWorld(layout.thief.tx, layout.thief.tz);
      const tpat = (layout.thief.patrol || []).map((pt) => layout.toWorld(pt.tx, pt.tz));
      entities.thief = makeEntity('goblin_thief', tp.x, tp.z, 999, tpat);
      entities.thief.aiState = 'patrol';
    }

    const playerSpawn = layout.toWorld(layout.playerSpawn.tx, layout.playerSpawn.tz);
    const player = { x: playerSpawn.x, z: playerSpawn.z, vx: 0, vz: 0, radius: 0.42 };
    const nav = new DungeonNavigator();
    nav.sync(dungeon, entities);
    const ctx = makeCtx(dungeon, entities, nav);

    const movedDist = new Map();
    for (const g of gobs) movedDist.set(g.speakerId, 0);
    if (entities.thief) movedDist.set(entities.thief.speakerId, 0);

    for (let step = 0; step < 600; step++) {
      const t = step * dt;
      nav.sync(dungeon, entities);
      for (const g of gobs) {
        g.attackCooldown = Math.max(0, g.attackCooldown - dt);
        const r = updateGoblinMovement(g, player, ctx, dt, t);
        const px = g.x;
        const pz = g.z;
        let next = dungeon.resolveCircleCollision(g.x + r.moveX * dt, g.z + r.moveZ * dt, g.radius);
        next = resolveProps(next.x, next.z, g.radius, entities);
        g.x = next.x;
        g.z = next.z;
        movedDist.set(g.speakerId, movedDist.get(g.speakerId) + Math.hypot(g.x - px, g.z - pz));
        assert.ok(Number.isFinite(g.x) && Number.isFinite(g.z), `seed=${seed}: NaN goblin position`);
        const tile = nav.worldToTile(g.x, g.z);
        assert.ok(layout.tiles[tile.tz]?.[tile.tx] > 0, `seed=${seed}: goblin (${g.type}) off floor at (${tile.tx},${tile.tz})`);
      }
      if (entities.thief) {
        const th = entities.thief;
        const r = updateThiefMovement(th, player, ctx, dt, t);
        const px = th.x;
        const pz = th.z;
        let next = dungeon.resolveCircleCollision(th.x + r.moveX * dt, th.z + r.moveZ * dt, th.radius);
        next = resolveProps(next.x, next.z, th.radius, entities);
        th.x = next.x;
        th.z = next.z;
        movedDist.set(th.speakerId, movedDist.get(th.speakerId) + Math.hypot(th.x - px, th.z - pz));
        assert.ok(Number.isFinite(th.x) && Number.isFinite(th.z), `seed=${seed}: NaN thief position`);
        const tile = nav.worldToTile(th.x, th.z);
        assert.ok(layout.tiles[tile.tz]?.[tile.tx] > 0, `seed=${seed}: thief off floor at (${tile.tx},${tile.tz})`);
      }
    }

    for (const g of gobs) {
      if (g.patrol.length >= 2 || g.aiState === 'chase') {
        assert.ok(movedDist.get(g.speakerId) > 0.5, `seed=${seed}: goblin ${g.type}#${g.speakerId} stalled (${movedDist.get(g.speakerId).toFixed(2)}m)`);
      }
    }
    if (entities.thief && entities.thief.patrol.length >= 2) {
      assert.ok(movedDist.get(entities.thief.speakerId) > 0.5, `seed=${seed}: thief stalled`);
    }
  }
});

test('Boss shared A* pathing steers around walls cleanly', () => {
  const layout = makeGridLayout([
    '.......',
    '..###..',
    '.......',
  ]);
  const dungeon = makeDungeonFromLayout(layout);
  const start = layout.toWorld(3, 2);
  const target = layout.toWorld(3, 0);
  const boss = makeEntity('goblin_brute', start.x, start.z, 888);
  boss.isBoss = true;
  boss.radius = 0.85;
  const entities = { chests: [], blockers: [], tables: [], traps: { traps: [] }, gasClouds: [], goblins: [], boss };
  const nav = new DungeonNavigator();
  nav.sync(dungeon, entities);
  const ctx = makeCtx(dungeon, entities, nav);
  const res = updateBossPathing(boss, target.x, target.z, 2.3, ctx, 1 / 60);
  assert.ok(res.active, 'Boss A* path should be active around wall');
  assert.ok(Math.abs(res.moveX) > 0.5, 'Boss should steer laterally around wall instead of walking straight into it');
});
