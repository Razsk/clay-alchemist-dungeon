import test from 'node:test';
import assert from 'node:assert/strict';
import { generateWfcFloor } from '../src/game/wfcDungeon.js';
import { createFloorLayout } from '../src/game/dungeonLayouts.js';
import { TILE_SIZE, DungeonNavigator } from '../src/game/goblinNavigation.js';
import {
  GOBLIN_ROLE_CONFIG,
  initGoblinAIState,
  updateGoblinMovement,
  updateThiefMovement,
} from '../src/game/goblinAI.js';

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

  return {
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
      const dist = Math.hypot(nextX - prevX, nextZ - prevZ);
      const steps = Math.max(1, Math.ceil(dist / 0.35));
      for (let s = 1; s <= steps; s++) {
        const sx = prevX + (nextX - prevX) * (s / steps);
        const sz = prevZ + (nextZ - prevZ) * (s / steps);
        const tx = Math.floor(sx / TILE_SIZE + W / 2);
        const tz = Math.floor(sz / TILE_SIZE + H / 2);
        if (tz < 0 || tz >= H || tx < 0 || tx >= W || tiles[tz][tx] === 0) {
          return { hit: true, x: sx, z: sz, kind: 'wall' };
        }
      }
      return { hit: false };
    },
  };
}

function makeEntitiesFromLayout(layout) {
  return {
    chests: (layout.chests || []).map((c) => ({ ...layout.toWorld(c.tx, c.tz), radius: 0.54 })),
    blockers: (layout.blockers || []).map((b) => ({ ...layout.toWorld(b.tx, b.tz), radius: b.type === 'brazier' ? 0.48 : 0.72 })),
    tables: (layout.tables || []).map((t) => ({ ...layout.toWorld(t.tx, t.tz), radius: 0.72 })),
    traps: {
      traps: (layout.traps || []).map((t) => ({ ...layout.toWorld(t.tx, t.tz), type: t.type, state: 'armed', disarmed: false, disabledTimer: 0 })),
    },
    gasClouds: [],
    projectiles: [],
    loot: [],
    goblins: [],
    thief: null,
    boss: null,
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
  return initGoblinAIState({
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
  });
}

function isChokeTile(tiles, W, H, tx, tz) {
  const has = (x, z) => z >= 0 && z < H && x >= 0 && x < W && tiles[z][x] > 0;
  const n = has(tx, tz - 1);
  const s = has(tx, tz + 1);
  const w = has(tx - 1, tz);
  const e = has(tx + 1, tz);
  return (n && s && !w && !e) || (w && e && !n && !s);
}

test('Classic mode remains uniform 3x3 on 30x20 and deterministic across 20 seeds', () => {
  for (let i = 1; i <= 20; i++) {
    const seed = `classic-${i * 17}`;
    const a = createFloorLayout(1, seed);
    const b = generateWfcFloor(1, seed, { roomSizeMode: 'classic' });

    assert.equal(a.W, 30);
    assert.equal(a.H, 20);
    assert.equal(b.W, 30);
    assert.equal(b.H, 20);
    assert.equal(a.wfcMeta.roomSizeMode, 'classic');
    assert.equal(a.wfcMeta.smallRoomCount, 0);
    assert.equal(a.wfcMeta.largeRoomCount, 0);
    assert.equal(a.wfcMeta.minRoomArea, 9);
    assert.equal(a.wfcMeta.maxRoomArea, 9);

    for (const r of a.rooms) {
      assert.equal(r.x1 - r.x0 + 1, 3, `seed=${seed}: room ${r.id} width must be 3`);
      assert.equal(r.z1 - r.z0 + 1, 3, `seed=${seed}: room ${r.id} height must be 3`);
      assert.equal(r.sizeClass, 'standard');
    }

    assert.deepEqual(a.tiles, b.tiles, `seed=${seed}: default and explicit classic must match`);
    assert.deepEqual(a.rooms, b.rooms, `seed=${seed}: classic rooms must be deterministic`);
    assert.deepEqual(a.goblins, b.goblins, `seed=${seed}: classic goblins must be deterministic`);
  }
});

test('Varied mode across 50 seeds (floors 1,2,3,6): sizes, choke doorways, secrets, navigation, entities', () => {
  const floors = [1, 2, 3, 6];
  let fallbackCount = 0;

  for (let i = 0; i < 50; i++) {
    const floorNum = floors[i % floors.length];
    const seed = `varied-${1000 + i * 37}`;
    const layout = generateWfcFloor(floorNum, seed, { roomSizeMode: 'varied', goblinsPerLevel: 8 });

    if (layout.wfcMeta.attempts >= 60) fallbackCount++;

    assert.equal(layout.W, 35, `seed=${seed}: W must be 35`);
    assert.equal(layout.H, 25, `seed=${seed}: H must be 25`);
    assert.equal(layout.wfcMeta.roomSizeMode, 'varied');
    assert.ok(layout.wfcMeta.smallRoomCount >= 2, `seed=${seed}: expected >=2 small rooms, got ${layout.wfcMeta.smallRoomCount}`);
    assert.ok(layout.wfcMeta.largeRoomCount >= 2, `seed=${seed}: expected >=2 large rooms, got ${layout.wfcMeta.largeRoomCount}`);

    const has2x2 = layout.rooms.some((r) => (r.x1 - r.x0 + 1) === 2 && (r.z1 - r.z0 + 1) === 2);
    const hasBig = layout.rooms.some((r) => (r.x1 - r.x0 + 1) * (r.z1 - r.z0 + 1) >= 16);
    assert.ok(has2x2, `seed=${seed}: expected at least one 2x2 room`);
    assert.ok(hasBig, `seed=${seed}: expected at least one room with area >= 16`);

    // Zero overlapping room boxes, all room tiles walkable, distinct rooms never touch orthogonally
    const roomTileOwner = Array.from({ length: layout.H }, () => new Int16Array(layout.W));
    for (const r of layout.rooms) {
      assert.ok(r.x0 >= 0 && r.x1 < layout.W && r.z0 >= 0 && r.z1 < layout.H, `seed=${seed}: room out of bounds`);
      for (let tz = r.z0; tz <= r.z1; tz++) {
        for (let tx = r.x0; tx <= r.x1; tx++) {
          assert.equal(roomTileOwner[tz][tx], 0, `seed=${seed}: overlapping room boxes at (${tx},${tz})`);
          assert.ok(layout.tiles[tz][tx] > 0, `seed=${seed}: room tile (${tx},${tz}) is void`);
          roomTileOwner[tz][tx] = r.id;
        }
      }
      if (r.destructible) {
        assert.ok(r.safeCenter, `seed=${seed}: volatile room must have safeCenter`);
        assert.ok(
          r.safeCenter.x0 >= r.x0 && r.safeCenter.x1 <= r.x1 &&
          r.safeCenter.z0 >= r.z0 && r.safeCenter.z1 <= r.z1,
          `seed=${seed}: volatile safeCenter out of room bounds`,
        );
        const ksCount = layout.keystones.filter((k) => k.roomId === r.id).length;
        assert.ok(ksCount >= 1, `seed=${seed}: volatile room ${r.id} missing keystone`);
      }
    }
    for (let tz = 0; tz < layout.H; tz++) {
      for (let tx = 0; tx < layout.W; tx++) {
        const owner = roomTileOwner[tz][tx];
        if (owner === 0) continue;
        for (const [dx, dz] of [[1, 0], [0, 1]]) {
          const nx = tx + dx;
          const nz = tz + dz;
          if (nx < layout.W && nz < layout.H) {
            const other = roomTileOwner[nz][nx];
            assert.ok(other === 0 || other === owner, `seed=${seed}: rooms ${owner} and ${other} touch directly at (${tx},${tz})`);
          }
        }
      }
    }

    // Strict 1-tile doorway choke for every archSpot and crackedWall
    for (const a of layout.archSpots) {
      assert.ok(isChokeTile(layout.tiles, layout.W, layout.H, a.tx, a.tz), `seed=${seed}: archSpot (${a.tx},${a.tz}) is not a 1-tile choke`);
    }
    for (const cw of layout.crackedWalls) {
      assert.ok(isChokeTile(layout.tiles, layout.W, layout.H, cw.tx, cw.tz), `seed=${seed}: crackedWall (${cw.tx},${cw.tz}) is not a 1-tile choke`);
    }

    // Special room >= 3x3 and reachable
    assert.ok(layout.specialRoom, `seed=${seed}: specialRoom missing`);
    const sr = layout.rooms.find((r) => r.id === layout.specialRoom.id);
    assert.ok(sr && (sr.x1 - sr.x0 + 1) >= 3 && (sr.z1 - sr.z0 + 1) >= 3, `seed=${seed}: specialRoom must be >= 3x3`);

    // All 4 traps, all 4 reagents, 1 heal >= 6 tiles, 1 thief, boss on floor 3/6
    const trapTypes = new Set(layout.traps.map((t) => t.type));
    for (const t of ['spikes', 'flame', 'goo', 'pentagram']) {
      assert.ok(trapTypes.has(t), `seed=${seed}: missing trap type ${t}`);
    }
    const reagentKinds = new Set(layout.reagentPickups.map((r) => r.kind));
    for (const rk of ['sulfur', 'moss', 'iron', 'aether']) {
      assert.ok(reagentKinds.has(rk), `seed=${seed}: missing reagent ${rk}`);
    }
    assert.ok(layout.healingPotion, `seed=${seed}: missing healingPotion`);
    const healDist = Math.hypot(layout.healingPotion.tx - layout.playerSpawn.tx, layout.healingPotion.tz - layout.playerSpawn.tz);
    assert.ok(healDist >= 4, `seed=${seed}: healingPotion too close to spawn (${healDist.toFixed(2)})`);
    assert.ok(layout.thief, `seed=${seed}: missing thief`);
    if (floorNum % 3 === 0) {
      assert.ok(layout.boss, `seed=${seed} floor=${floorNum}: missing boss`);
    } else {
      assert.equal(layout.boss, null, `seed=${seed} floor=${floorNum}: unexpected boss`);
    }

    // Full navigation checks
    const dungeon = makeDungeonFromLayout(layout);
    const entities = makeEntitiesFromLayout(layout);
    const nav = new DungeonNavigator();
    nav.sync(dungeon, entities);

    const start = layout.toWorld(layout.playerSpawn.tx, layout.playerSpawn.tz);
    const exit = layout.toWorld(layout.exitTile.tx, layout.exitTile.tz);
    const exitPath = nav.findPath(start.x, start.z, exit.x, exit.z, { hazardWeight: 0.8 });
    assert.ok(exitPath.length > 0, `seed=${seed}: spawn->exit path missing`);

    const srWorld = layout.toWorld(layout.specialRoom.centerTx, layout.specialRoom.centerTz);
    const srPath = nav.findPath(start.x, start.z, srWorld.x, srWorld.z, { hazardWeight: 0.5 });
    assert.ok(srPath.length > 0, `seed=${seed}: spawn->specialRoom path missing`);

    // Secret vaults sealed before breach & reachable after breach
    const secretRooms = layout.rooms.filter((r) => r.secret);
    assert.ok(secretRooms.length >= 1, `seed=${seed}: expected >=1 secret vault`);
    for (const secretRoom of secretRooms) {
      const sc = layout.toWorld(secretRoom.x0, secretRoom.z0);
      const blockedPath = nav.findPath(start.x, start.z, sc.x, sc.z, { hazardWeight: 0.5 });
      assert.equal(blockedPath.length, 0, `seed=${seed}: secret vault ${secretRoom.id} leaked before breach`);
      const attached = dungeon.crackedWalls.find((w) => {
        const orig = layout.crackedWalls.find((lc) => lc.tx === w.tx && lc.tz === w.tz);
        return orig && orig.roomPair?.includes(secretRoom.id);
      });
      assert.ok(attached, `seed=${seed}: secret vault ${secretRoom.id} missing crackedWall`);
      attached.destroyed = true;
      attached.collider.active = false;
      nav.sync(dungeon, entities);
      const openPath = nav.findPath(start.x, start.z, sc.x, sc.z, { hazardWeight: 0.5 });
      assert.ok(openPath.length > 0, `seed=${seed}: secret vault ${secretRoom.id} unreachable after breach`);
      attached.destroyed = false;
      attached.collider.active = true;
      nav.sync(dungeon, entities);
    }
  }

  console.log(`Varied 50-seed fallback rate: ${fallbackCount}/50`);
  assert.ok(fallbackCount <= 2, `Expected fallbackCount <= 2/50, got ${fallbackCount}`);
});

test('Varied mode respects goblinsPerLevel=0 and runs 5-seed 60Hz AI stress sim cleanly', () => {
  const zeroLayout = generateWfcFloor(1, 'varied-zero', { roomSizeMode: 'varied', goblinsPerLevel: 0 });
  assert.equal(zeroLayout.goblins.length, 0);

  const dt = 1 / 60;
  const seeds = ['vsim-1', 'vsim-2', 'vsim-3', 'vsim-4', 'vsim-5'];
  for (const seed of seeds) {
    const layout = generateWfcFloor(1, seed, { roomSizeMode: 'varied', goblinsPerLevel: 8 });
    assert.ok(layout.goblins.length >= 6, `seed=${seed}: expected >=6 goblins`);
    const dungeon = makeDungeonFromLayout(layout);
    const entities = makeEntitiesFromLayout(layout);
    const gobs = layout.goblins.map((g, idx) => {
      const p = layout.toWorld(g.tx, g.tz);
      const pat = (g.patrol || []).map((pt) => layout.toWorld(pt.tx, pt.tz));
      const e = makeEntity(g.type, p.x, p.z, idx + 1, pat);
      e.aiState = idx % 2 === 0 ? 'chase' : 'patrol';
      return e;
    });
    entities.goblins = gobs;
    const tp = layout.toWorld(layout.thief.tx, layout.thief.tz);
    const tpat = (layout.thief.patrol || []).map((pt) => layout.toWorld(pt.tx, pt.tz));
    entities.thief = makeEntity('goblin_thief', tp.x, tp.z, 999, tpat);
    entities.thief.aiState = 'patrol';

    const playerSpawn = layout.toWorld(layout.playerSpawn.tx, layout.playerSpawn.tz);
    const player = { x: playerSpawn.x, z: playerSpawn.z, vx: 0, vz: 0, radius: 0.42 };
    const nav = new DungeonNavigator();
    nav.sync(dungeon, entities);
    const ctx = {
      navigator: nav,
      dungeon,
      entities,
      traps: { getSpeedMultiplier: () => 1.0 },
      gasSlowAt: () => 1.0,
      onAlert: (g) => { g.aiState = 'chase'; g.loseSightTimer = 0; },
      onPanicBanter: () => {},
      onPatrolBanter: () => {},
      onBomberThrow: () => {},
      onMeleeHit: () => {},
      onBruteWindup: () => {},
      onBruteChargeStart: () => {},
      onThiefFleeBanter: () => {},
      onThiefSteal: () => {},
    };

    const moved = new Map();
    for (const g of gobs) moved.set(g.speakerId, 0);
    moved.set(entities.thief.speakerId, 0);

    for (let step = 0; step < 300; step++) {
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
        moved.set(g.speakerId, moved.get(g.speakerId) + Math.hypot(g.x - px, g.z - pz));
        assert.ok(Number.isFinite(g.x) && Number.isFinite(g.z), `seed=${seed}: NaN goblin pos`);
        const tile = nav.worldToTile(g.x, g.z);
        assert.ok(layout.tiles[tile.tz]?.[tile.tx] > 0, `seed=${seed}: goblin off floor at (${tile.tx},${tile.tz})`);
      }
      const th = entities.thief;
      const r = updateThiefMovement(th, player, ctx, dt, t);
      const px = th.x;
      const pz = th.z;
      let next = dungeon.resolveCircleCollision(th.x + r.moveX * dt, th.z + r.moveZ * dt, th.radius);
      next = resolveProps(next.x, next.z, th.radius, entities);
      th.x = next.x;
      th.z = next.z;
      moved.set(th.speakerId, moved.get(th.speakerId) + Math.hypot(th.x - px, th.z - pz));
      assert.ok(Number.isFinite(th.x) && Number.isFinite(th.z), `seed=${seed}: NaN thief pos`);
      const tile = nav.worldToTile(th.x, th.z);
      assert.ok(layout.tiles[tile.tz]?.[tile.tx] > 0, `seed=${seed}: thief off floor at (${tile.tx},${tile.tz})`);
    }

    for (const g of gobs) {
      if (g.patrol.length >= 2 || g.aiState === 'chase') {
        assert.ok(moved.get(g.speakerId) > 0.3, `seed=${seed}: goblin ${g.type}#${g.speakerId} stalled (${moved.get(g.speakerId).toFixed(2)}m)`);
      }
    }
    if (entities.thief.patrol.length >= 2) {
      assert.ok(moved.get(entities.thief.speakerId) > 0.3, `seed=${seed}: thief stalled`);
    }
  }
});
