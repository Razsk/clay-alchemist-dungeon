/**
 * Automated Node.js verification for Floor 10 Sovereign Kiln Endgame layout,
 * Overfired Floor 11+ scaling, and Kiln Mutators.
 */
import assert from 'node:assert/strict';
import { createFloorLayout } from '../src/game/dungeonLayouts.js';

// 1. Verify Floor 10 bespoke Sovereign Kiln layout
const f10 = createFloorLayout(10, 'sovereign-test-2026');
assert.equal(f10.floorNum, 10, 'floorNum should be 10');
assert.equal(f10.isFinalFloor, true, 'isFinalFloor should be true');
assert.equal(f10.floorTheme.id, 'sovereign', 'floorTheme should be sovereign');
assert.equal(f10.boss?.type, 'boss_kiln_king', 'Final boss should be boss_kiln_king');
assert.equal(f10.boss?.isFinalBoss, true, 'Final boss flag should be true');
assert.equal(f10.boss?.name, 'Kiln-King Krag', 'Boss name should be Kiln-King Krag');
assert.ok(f10.sovereignAnvil, 'Floor 10 should include sovereignAnvil in Prep Antechamber');
assert.equal(f10.throneBanners?.length, 4, 'Floor 10 should have 4 Imperial Throne Banners');
assert.equal(f10.thief?.isMasterThief, true, 'Floor 10 thief should be Master Thief');

const arenaKeystones = f10.keystones.filter((k) => k.isArenaKeystone);
assert.equal(arenaKeystones.length, 4, 'Boss Arena should have 4 Corner Kiln Keystones');

const trapTypes = new Set(f10.traps.map((t) => t.type));
for (const expected of ['spikes', 'flame', 'goo', 'pentagram']) {
  assert.ok(trapTypes.has(expected), `Floor 10 should contain ${expected} trap`);
}

// Verify BFS reachability from playerSpawn to boss tile and exitTile (blocking secret wall)
const cracked = new Set(f10.crackedWalls.map((w) => `${w.tx},${w.tz}`));
const q = [[f10.playerSpawn.tx, f10.playerSpawn.tz]];
const seen = new Set([`${f10.playerSpawn.tx},${f10.playerSpawn.tz}`]);
while (q.length) {
  const [x, z] = q.shift();
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const nx = x + dx;
    const nz = z + dz;
    const k = `${nx},${nz}`;
    if (nx < 0 || nz < 0 || nx >= f10.W || nz >= f10.H) continue;
    if (seen.has(k) || cracked.has(k) || f10.tiles[nz][nx] === 0) continue;
    seen.add(k);
    q.push([nx, nz]);
  }
}
assert.ok(seen.has(`${f10.boss.tx},${f10.boss.tz}`), 'Kiln-King Krag must be reachable from spawn');
assert.ok(seen.has(`${f10.exitTile.tx},${f10.exitTile.tz}`), 'Ascension Portal must be reachable from spawn');
assert.ok(!seen.has(`${f10.thief.tx},${f10.thief.tz}`), 'Hoard Vault Master Thief should be behind cracked secret wall');

// 2. Verify Volatile Dungeon mutator adds extra kegs on Floor 10
const f10Vol = createFloorLayout(10, 'sovereign-test-2026', { mutators: { volatile_dungeon: true } });
assert.ok(f10Vol.kegs.length > f10.kegs.length, 'Volatile Dungeon mutator should add extra kegs');

// 3. Verify Overfired Endless Mode (Floor 11+) resumes WFC cleanly
const f11 = createFloorLayout(11, 'sovereign-test-2026');
assert.equal(f11.floorNum, 11, 'Floor 11 should generate cleanly');
assert.ok(!f11.isFinalFloor, 'Floor 11 should resume WFC endless mode');
assert.ok(f11.rooms.length >= 4, 'Floor 11 should have WFC rooms');

console.log('PASS: All Floor 10 Sovereign Kiln, Mutator, and Floor 11 Overfired checks passed!');
