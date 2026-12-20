/**
 * Role-based goblin AI movement controller (pure JS, no Three.js dependency).
 * Distinct movement identities:
 *   - Grunt  : agile pack skirmisher (A* pursuit, flanking, crowd separation, close lunge, dodge)
 *   - Bomber : kiting ranged artillery (4.2–7.8m sweet spot, tactical retreat, strafe & lead-aim, LOS-only throws, vantage peek)
 *   - Brute  : heavy momentum juggernaut (weighty inertia, slow turn, fearless of potions, direct A* march, telegraphed bull-rush)
 *   - Thief  : hyper-agile escape artist (high-connectivity anti-corner escape, A* loot snatching, zig-zag weave, sharp dodges)
 *   - Boss   : shared A* pathing with weighty turn rate
 */

import { turnToward } from './goblinNavigation.js';

export const GOBLIN_ROLE_CONFIG = {
  goblin_grunt: {
    speed: 2.95,
    patrolMult: 0.58,
    returnMult: 0.75,
    turnRate: 12.0,
    hazardWeight: 0.8,
    mass: 1.0,
    spotDist: 10.0,
    coneDist: 13.0,
    hearDist: 3.8,
    panicsFromPotions: true,
    roleStyle: 'grunt',
  },
  goblin_bomber: {
    speed: 3.15,
    patrolMult: 0.55,
    returnMult: 0.75,
    turnRate: 11.0,
    hazardWeight: 1.35,
    mass: 0.9,
    spotDist: 10.5,
    coneDist: 13.5,
    hearDist: 3.8,
    minRange: 3.8,
    idealRange: 6.0,
    maxRange: 8.2,
    panicsFromPotions: true,
    roleStyle: 'bomber',
  },
  goblin_brute: {
    speed: 2.15,
    patrolMult: 0.48,
    returnMult: 0.68,
    turnRate: 4.8,
    chargeTurnRate: 1.7,
    accelRate: 5.5,
    hazardWeight: 0.25,
    mass: 2.6,
    spotDist: 9.5,
    coneDist: 12.0,
    hearDist: 4.0,
    panicsFromPotions: false,
    roleStyle: 'brute',
  },
  goblin_thief: {
    speed: 4.95,
    patrolMult: 0.68,
    turnRate: 16.0,
    hazardWeight: 1.65,
    mass: 0.75,
    fleeDist: 5.8,
    panicsFromPotions: true,
    roleStyle: 'thief',
  },
};

const DODGE_ANGLES = [
  0,
  Math.PI * 0.25,
  -Math.PI * 0.25,
  Math.PI * 0.5,
  -Math.PI * 0.5,
  Math.PI * 0.75,
  -Math.PI * 0.75,
  Math.PI,
];

export function initGoblinAIState(entity) {
  const sid = entity.speakerId || 0;
  entity.path = [];
  entity.pathIdx = 0;
  entity.pathTargetTx = null;
  entity.pathTargetTz = null;
  entity.repathTimer = Math.random() * 0.25;
  entity.topologyVersion = -1;
  entity.stuckTimer = 0;
  entity.stuckCount = 0;
  entity.lastCheckX = entity.x || 0;
  entity.lastCheckZ = entity.z || 0;
  entity.subState = 'patrol';
  entity.flankSign = sid % 2 === 0 ? 1 : -1;
  entity.flankFlipTimer = 0;
  entity.strafeSign = sid % 2 === 0 ? 1 : -1;
  entity.strafeTimer = 1.5 + Math.random() * 1.2;
  entity.lungeTimer = 0;
  entity.lungeCooldown = 0.8;
  entity.chargePhase = 'none';
  entity.chargeTimer = 0;
  entity.chargeCooldown = 1.8;
  entity.chargeDirX = 0;
  entity.chargeDirZ = 1;
  entity.throwPauseTimer = 0;
  entity.moveVelX = 0;
  entity.moveVelZ = 0;
  entity.escapeTarget = null;
  entity.escapeTimer = 0;
  entity.vantageTarget = null;
  entity.vantageTimer = 0;
  entity.isMoving = false;
  return entity;
}

function getMass(entity) {
  if (entity.isBoss) return 5.0;
  return GOBLIN_ROLE_CONFIG[entity.type]?.mass ?? 1.0;
}

function clearPath(entity) {
  entity.path.length = 0;
  entity.pathIdx = 0;
  entity.pathTargetTx = null;
  entity.pathTargetTz = null;
}

function followPathTo(entity, goalX, goalZ, speed, ctx, dt, opts = {}) {
  const navigator = ctx.navigator;
  const dungeon = ctx.dungeon;
  const entities = ctx.entities;
  const hazardWeight = opts.hazardWeight ?? 1.0;
  const repathInterval = opts.repathInterval ?? 0.35;

  entity.repathTimer = Math.max(0, (entity.repathTimer || 0) - dt);

  const gt = navigator.worldToTile(goalX, goalZ);
  const targetTileChanged = entity.pathTargetTx !== gt.tx || entity.pathTargetTz !== gt.tz;
  const topoChanged = entity.topologyVersion !== navigator.topologyVersion;

  const needsPath =
    entity.path.length === 0 ||
    entity.pathIdx >= entity.path.length ||
    topoChanged ||
    (entity.repathTimer <= 0 && (targetTileChanged || entity.stuckCount > 0));

  if (needsPath) {
    entity.path = navigator.findPath(entity.x, entity.z, goalX, goalZ, {
      hazardWeight,
      propCost: 30.0,
    });
    entity.pathIdx = 0;
    entity.pathTargetTx = gt.tx;
    entity.pathTargetTz = gt.tz;
    entity.topologyVersion = navigator.topologyVersion;
    entity.repathTimer = repathInterval + Math.random() * 0.12;
  }

  if (entity.path.length === 0 || entity.pathIdx >= entity.path.length) {
    return { vx: 0, vz: 0, dirX: 0, dirZ: 0, active: false };
  }

  // Advance waypoint when reached
  while (entity.pathIdx < entity.path.length) {
    const wp = entity.path[entity.pathIdx];
    const isLast = entity.pathIdx === entity.path.length - 1;
    const arriveDist = isLast ? 0.30 : (navigator.isTileClear(wp.tx, wp.tz) ? 0.58 : 0.45);
    if (Math.hypot(wp.x - entity.x, wp.z - entity.z) <= arriveDist) {
      entity.pathIdx++;
    } else {
      break;
    }
  }

  if (entity.pathIdx >= entity.path.length) {
    return { vx: 0, vz: 0, dirX: 0, dirZ: 0, active: false };
  }

  // Smooth lookahead shortcutting (never cuts doorway corners thanks to shoulder-checked clear lane)
  if (entity.pathIdx + 1 < entity.path.length) {
    const nextWp = entity.path[entity.pathIdx + 1];
    if (navigator.hasClearWalkLane(dungeon, entities, entity.x, entity.z, nextWp.x, nextWp.z, entity.radius || 0.36, hazardWeight)) {
      entity.pathIdx++;
    }
  }

  const wp = entity.path[entity.pathIdx];
  const dx = wp.x - entity.x;
  const dz = wp.z - entity.z;
  const d = Math.hypot(dx, dz);
  if (d < 1e-4) {
    return { vx: 0, vz: 0, dirX: 0, dirZ: 0, active: false };
  }
  const dirX = dx / d;
  const dirZ = dz / d;
  return { vx: dirX * speed, vz: dirZ * speed, dirX, dirZ, active: true };
}

function computeSeparation(entity, ctx) {
  let sx = 0;
  let sz = 0;
  const entities = ctx.entities;
  if (!entities) return { x: 0, z: 0 };

  const selfMass = getMass(entity);
  const selfR = entity.radius || 0.36;

  const applyFrom = (other) => {
    if (!other || other === entity || other.dead) return;
    const dx = entity.x - other.x;
    const dz = entity.z - other.z;
    const minD = selfR + (other.radius || 0.36) + 0.50;
    const d2 = dx * dx + dz * dz;
    if (d2 >= minD * minD) return;
    const d = Math.sqrt(d2);
    const otherMass = getMass(other);
    const weight = otherMass / (selfMass + otherMass);
    if (d > 1e-4) {
      const strength = ((minD - d) / minD) * 2.4 * weight;
      sx += (dx / d) * strength;
      sz += (dz / d) * strength;
    } else {
      const ang = ((entity.speakerId || 1) * 1.618) % (Math.PI * 2);
      sx += Math.cos(ang) * 1.4 * weight;
      sz += Math.sin(ang) * 1.4 * weight;
    }
  };

  const goblins = entities.goblins || [];
  for (let i = 0; i < goblins.length; i++) applyFrom(goblins[i]);
  if (entities.thief) applyFrom(entities.thief);
  if (entities.boss) applyFrom(entities.boss);

  const mag = Math.hypot(sx, sz);
  if (mag > 2.2) {
    sx = (sx / mag) * 2.2;
    sz = (sz / mag) * 2.2;
  }
  return { x: sx, z: sz };
}

function computeBlockerNudge(entity, entities) {
  if (!entities) return { x: 0, z: 0 };
  let nx = 0;
  let nz = 0;
  const selfR = entity.radius || 0.36;

  const applyList = (arr) => {
    if (!arr) return;
    for (let i = 0; i < arr.length; i++) {
      const obj = arr[i];
      if (!obj) continue;
      const dx = entity.x - obj.x;
      const dz = entity.z - obj.z;
      const minD = selfR + (obj.radius || 0.5) + 0.32;
      const d2 = dx * dx + dz * dz;
      if (d2 >= minD * minD || d2 < 1e-6) continue;
      const d = Math.sqrt(d2);
      const strength = ((minD - d) / minD) * 1.3;
      nx += (dx / d) * strength;
      nz += (dz / d) * strength;
    }
  };

  applyList(entities.chests);
  applyList(entities.blockers);
  applyList(entities.tables);
  return { x: nx, z: nz };
}

function pickBestDodgeDir(entity, threatX, threatZ, ctx, cfg) {
  const navigator = ctx.navigator;
  const dungeon = ctx.dungeon;
  const entities = ctx.entities;

  const awayX = entity.x - threatX;
  const awayZ = entity.z - threatZ;
  const awayLen = Math.hypot(awayX, awayZ);
  const baseAng = awayLen > 0.05 ? Math.atan2(awayZ, awayX) : (entity.facing || 0);
  const probeDist = 1.35;
  const radius = entity.radius || 0.36;

  let bestX = Math.cos(baseAng);
  let bestZ = Math.sin(baseAng);
  let bestScore = -Infinity;

  for (let i = 0; i < DODGE_ANGLES.length; i++) {
    const ang = baseAng + DODGE_ANGLES[i];
    const cx = Math.cos(ang);
    const cz = Math.sin(ang);
    const px = entity.x + cx * probeDist;
    const pz = entity.z + cz * probeDist;
    const t = navigator.worldToTile(px, pz);
    if (!navigator.isTileWalkable(t.tx, t.tz)) continue;

    let score = 0;
    const isClear = navigator.isTileClear(t.tx, t.tz);
    score += isClear ? 3.5 : -2.5;
    if (navigator.hasClearWalkLane(dungeon, entities, entity.x, entity.z, px, pz, radius, 0)) {
      score += 2.2;
    }
    const awayDot = Math.cos(DODGE_ANGLES[i]);
    score += awayDot * 1.9;
    const hz = navigator.getHazardAtWorld(px, pz);
    score -= hz * (cfg.hazardWeight ?? 1.0) * 0.45;
    // Slight preference to open tiles over dead ends
    score += (navigator.connectivity[t.tz * navigator.W + t.tx] || 0) * 0.35;

    if (score > bestScore) {
      bestScore = score;
      bestX = cx;
      bestZ = cz;
    }
  }
  return { dirX: bestX, dirZ: bestZ };
}

function computeProjectileDodge(entity, ctx, cfg) {
  if (!cfg.panicsFromPotions) return { panicked: false, dirX: 0, dirZ: 0 };
  const projectiles = ctx.entities?.projectiles;
  if (!projectiles || projectiles.length === 0) return { panicked: false, dirX: 0, dirZ: 0 };

  let threatX = 0;
  let threatZ = 0;
  let threatCount = 0;

  for (let i = 0; i < projectiles.length; i++) {
    const pr = projectiles[i];
    if (!pr || pr.isEnemy) continue;

    const ex = Number.isFinite(pr.ex) ? pr.ex : pr.x;
    const ez = Number.isFinite(pr.ez) ? pr.ez : pr.z;
    const blastR = (pr.spec?.radius || 2.5) + 0.85;
    const dLanding = Math.hypot(entity.x - ex, entity.z - ez);
    const hitLanding = dLanding < blastR;

    const py = Number.isFinite(pr.y) ? pr.y : 0;
    const dLive = Math.hypot(entity.x - pr.x, entity.z - pr.z);
    const hitLive = py < 2.2 && dLive < 2.6;

    if (hitLanding || hitLive) {
      threatX += hitLanding ? ex : pr.x;
      threatZ += hitLanding ? ez : pr.z;
      threatCount++;
    }
  }

  if (threatCount === 0) return { panicked: false, dirX: 0, dirZ: 0 };
  const avgX = threatX / threatCount;
  const avgZ = threatZ / threatCount;
  const best = pickBestDodgeDir(entity, avgX, avgZ, ctx, cfg);
  return { panicked: true, dirX: best.dirX, dirZ: best.dirZ };
}

function updateStuckRecovery(entity, intendedSpeed, dt, navigator) {
  if (intendedSpeed <= 0.45) {
    entity.stuckTimer = 0;
    entity.lastCheckX = entity.x;
    entity.lastCheckZ = entity.z;
    return { x: 0, z: 0 };
  }

  entity.stuckTimer = (entity.stuckTimer || 0) + dt;
  if (entity.stuckTimer < 0.35) return { x: 0, z: 0 };

  const moved = Math.hypot(entity.x - entity.lastCheckX, entity.z - entity.lastCheckZ);
  entity.stuckTimer = 0;
  entity.lastCheckX = entity.x;
  entity.lastCheckZ = entity.z;

  if (moved < 0.14) {
    entity.stuckCount = (entity.stuckCount || 0) + 1;
    entity.repathTimer = 0;
    if (entity.stuckCount >= 2) {
      const t = navigator.worldToTile(entity.x, entity.z);
      const snap = navigator.findNearestWalkableTile(t.tx, t.tz, true);
      if (snap) {
        const tc = navigator.tileToWorld(snap.tx, snap.tz);
        const dx = tc.x - entity.x;
        const dz = tc.z - entity.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.05) {
          return { x: (dx / d) * 1.4, z: (dz / d) * 1.4 };
        }
      }
    }
  } else {
    entity.stuckCount = 0;
  }
  return { x: 0, z: 0 };
}

function canSpotPlayer(g, player, navigator, dungeon, cfg) {
  const dx = player.x - g.x;
  const dz = player.z - g.z;
  const dist = Math.hypot(dx, dz);
  if (dist < cfg.hearDist) return true;
  if (dist > cfg.coneDist) return false;
  if (!navigator.hasVisualLos(dungeon, g.x, g.z, player.x, player.z, 0.16)) return false;
  if (dist < cfg.spotDist) return true;
  if (dist > 0.1) {
    const fx = Math.sin(g.facing);
    const fz = Math.cos(g.facing);
    return (dx * fx + dz * fz) / dist > 0.35;
  }
  return false;
}

function stepPatrol(g, spd, cfg, ctx, dt, time) {
  const patrol = g.patrol;
  if (!patrol || patrol.length === 0) return { vx: 0, vz: 0, targetFacing: g.facing };
  const wp = patrol[g.patrolIdx % patrol.length];
  if (g.waitTimer > 0) {
    g.waitTimer -= dt;
    const glance = g.facing + Math.sin(time * 2.2 + (g.phase || 0)) * dt * 0.9;
    return { vx: 0, vz: 0, targetFacing: glance };
  }
  if (!wp) return { vx: 0, vz: 0, targetFacing: g.facing };

  const wdx = wp.x - g.x;
  const wdz = wp.z - g.z;
  const wd = Math.hypot(wdx, wdz);
  const wTile = ctx.navigator.worldToTile(wp.x, wp.z);
  const wpBlocked = !ctx.navigator.isTileClear(wTile.tx, wTile.tz);

  if (wd < 0.55 || (wpBlocked && wd < 0.95)) {
    g.patrolIdx = (g.patrolIdx + 1) % patrol.length;
    g.waitTimer = g.isThief ? (0.45 + Math.random() * 0.50) : (0.9 + Math.random() * 1.1);
    clearPath(g);
    return { vx: 0, vz: 0, targetFacing: g.facing };
  }

  const move = followPathTo(g, wp.x, wp.z, spd, ctx, dt, {
    hazardWeight: cfg.hazardWeight,
    repathInterval: 0.6,
  });
  if (!move.active) {
    // Unreachable patrol point: advance gracefully
    g.patrolIdx = (g.patrolIdx + 1) % patrol.length;
    g.waitTimer = 0.5;
    clearPath(g);
    return { vx: 0, vz: 0, targetFacing: g.facing };
  }
  return { vx: move.vx, vz: move.vz, targetFacing: Math.atan2(move.dirX, move.dirZ) };
}

function updateGruntChase(g, player, dx, dz, dist, spd, cfg, ctx, dt, time) {
  const navigator = ctx.navigator;
  const dungeon = ctx.dungeon;
  const entities = ctx.entities;

  g.lungeTimer = Math.max(0, (g.lungeTimer || 0) - dt);
  g.lungeCooldown = Math.max(0, (g.lungeCooldown || 0) - dt);
  g.flankFlipTimer = Math.max(0, (g.flankFlipTimer || 0) - dt);

  const meleeRange = g.radius + player.radius + 0.18;
  const targetFacing = Math.atan2(dx, dz);

  // 1. Melee strike range with subtle orbiting pressure & pack separation
  if (dist <= meleeRange) {
    g.subState = 'melee';
    if ((g.meleeAnimCooldown || 0) <= 0) {
      g.animator?.triggerAttack?.(0.56);
      g.meleeAnimCooldown = 0.85;
    }
    ctx.onMeleeHit?.(g, 1);
    const orbitX = -dz / Math.max(0.05, dist);
    const orbitZ = dx / Math.max(0.05, dist);
    const sep = computeSeparation(g, ctx);
    return {
      vx: orbitX * spd * 0.28 * g.flankSign + sep.x * spd * 0.72,
      vz: orbitZ * spd * 0.28 * g.flankSign + sep.z * spd * 0.72,
      targetFacing,
    };
  }

  // 2. Active close-range dart lunge (with pack separation so lungers fan out)
  if (g.lungeTimer > 0) {
    g.subState = 'lunge';
    const lx = dx / Math.max(0.05, dist);
    const lz = dz / Math.max(0.05, dist);
    const sep = computeSeparation(g, ctx);
    return {
      vx: lx * spd * 1.34 + sep.x * spd * 0.65,
      vz: lz * spd * 1.34 + sep.z * spd * 0.65,
      targetFacing,
    };
  }

  const clearLane = navigator.hasClearWalkLane(dungeon, entities, g.x, g.z, player.x, player.z, g.radius, 0);

  // 3. Trigger dart lunge burst
  if (dist <= 2.75 && g.lungeCooldown <= 0 && clearLane) {
    g.lungeTimer = 0.32;
    g.lungeCooldown = 2.3;
    g.hopTimer = 0.22;
    g.subState = 'lunge';
    const lx = dx / Math.max(0.05, dist);
    const lz = dz / Math.max(0.05, dist);
    const sep = computeSeparation(g, ctx);
    return {
      vx: lx * spd * 1.34 + sep.x * spd * 0.65,
      vz: lz * spd * 1.34 + sep.z * spd * 0.65,
      targetFacing,
    };
  }

  // 4. Pack flanking approach when mid-range with LOS
  const hasLos = navigator.hasVisualLos(dungeon, g.x, g.z, player.x, player.z, 0.16);
  if (dist > 2.3 && dist <= 5.6 && hasLos) {
    // Count chasing grunt pack peers to spread flank slots wider
    let peerRank = 0;
    const goblins = entities?.goblins || [];
    for (let i = 0; i < goblins.length; i++) {
      const o = goblins[i];
      if (!o || o === g || o.dead || o.type !== 'goblin_grunt' || o.aiState !== 'chase') continue;
      if ((o.speakerId || 0) < (g.speakerId || 0)) peerRank++;
    }
    const baseAngle = Math.atan2(dz, dx);
    const spread = 0.62 + Math.min(0.45, peerRank * 0.18);
    const distScale = Math.min(1.0, (dist - 2.0) / 2.2);
    const flankAng = baseAngle + g.flankSign * spread * distScale;
    const fx = Math.cos(flankAng);
    const fz = Math.sin(flankAng);
    const probeX = g.x + fx * 1.15;
    const probeZ = g.z + fz * 1.15;

    if (navigator.hasClearWalkLane(dungeon, entities, g.x, g.z, probeX, probeZ, g.radius, cfg.hazardWeight)) {
      g.subState = 'flank';
      const sep = computeSeparation(g, ctx);
      const weave = Math.sin(time * 5.2 + (g.phase || 0)) * 0.14;
      const vx = (fx - fz * weave) * spd + sep.x * spd * 0.45;
      const vz = (fz + fx * weave) * spd + sep.z * spd * 0.45;
      return { vx, vz, targetFacing };
    } else if (g.flankFlipTimer <= 0) {
      g.flankSign = -g.flankSign;
      g.flankFlipTimer = 1.1;
    }
  }

  // 5. Standard A* pursuit with separation & slight open-space dart weave
  g.subState = 'pursue';
  const move = followPathTo(g, player.x, player.z, spd, ctx, dt, {
    hazardWeight: cfg.hazardWeight,
    repathInterval: 0.30,
  });
  const sep = computeSeparation(g, ctx);
  if (!move.active) {
    return { vx: sep.x * spd * 0.4, vz: sep.z * spd * 0.4, targetFacing };
  }
  return {
    vx: move.vx + sep.x * spd * 0.38,
    vz: move.vz + sep.z * spd * 0.38,
    targetFacing: Math.atan2(move.dirX, move.dirZ),
  };
}

function updateBomberChase(g, player, dx, dz, dist, spd, cfg, ctx, dt) {
  const navigator = ctx.navigator;
  const dungeon = ctx.dungeon;
  const entities = ctx.entities;

  g.throwPauseTimer = Math.max(0, (g.throwPauseTimer || 0) - dt);
  g.strafeTimer = Math.max(0, (g.strafeTimer || 0) - dt);
  g.escapeTimer = Math.max(0, (g.escapeTimer || 0) - dt);
  g.vantageTimer = Math.max(0, (g.vantageTimer || 0) - dt);

  const hasThrowLos = navigator.hasVisualLos(dungeon, g.x, g.z, player.x, player.z, 0.18);
  const facingPlayer = Math.atan2(dx, dz);

  // Throw ONLY when LOS is completely clear and within throwing pocket
  if (g.attackCooldown <= 0 && hasThrowLos && dist >= 2.2 && dist <= 8.4) {
    const leadX = player.x + (player.vx || 0) * 0.26 + (Math.random() - 0.5) * 0.9;
    const leadZ = player.z + (player.vz || 0) * 0.26 + (Math.random() - 0.5) * 0.9;
    ctx.onBomberThrow?.(g, leadX, leadZ);
    g.attackCooldown = 3.0;
    g.throwPauseTimer = 0.28;
    g.animator?.triggerAttack?.(0.58);
  }

  // 1. KITE / RETREAT when player gets too close (< 3.8m)
  if (dist < cfg.minRange) {
    g.subState = 'kite';
    const reachedEscape =
      g.escapeTarget && Math.hypot(g.escapeTarget.x - g.x, g.escapeTarget.z - g.z) < 0.7;
    if (!g.escapeTarget || reachedEscape || g.escapeTimer <= 0 || g.topologyVersion !== navigator.topologyVersion) {
      g.escapeTarget = navigator.findEscapeTile(g.x, g.z, player.x, player.z, dungeon, {
        idealDist: 6.2,
        wantLos: true,
        hazardWeight: cfg.hazardWeight,
        maxSteps: 10,
      });
      g.escapeTimer = 0.45;
    }

    let move = { vx: 0, vz: 0, dirX: 0, dirZ: 0, active: false };
    if (g.escapeTarget) {
      move = followPathTo(g, g.escapeTarget.x, g.escapeTarget.z, spd * 1.04, ctx, dt, {
        hazardWeight: cfg.hazardWeight,
        repathInterval: 0.28,
      });
    }

    // Fallback direct retreat vector if BFS returned nothing
    if (!move.active) {
      const away = pickBestDodgeDir(g, player.x, player.z, ctx, cfg);
      const probeX = g.x + away.dirX * 1.0;
      const probeZ = g.z + away.dirZ * 1.0;
      if (navigator.isTileWalkable(navigator.worldToTile(probeX, probeZ).tx, navigator.worldToTile(probeX, probeZ).tz)) {
        move = { vx: away.dirX * spd * 1.04, vz: away.dirZ * spd * 1.04, dirX: away.dirX, dirZ: away.dirZ, active: true };
      } else if (dist < 1.1 && ctx.onMeleeHit) {
        // Emergency shove ONLY when genuinely cornered at point-blank
        if ((g.meleeAnimCooldown || 0) <= 0) {
          g.animator?.triggerAttack?.(0.58);
          g.meleeAnimCooldown = 0.9;
        }
        ctx.onMeleeHit(g, 1);
      }
    }

    const sep = computeSeparation(g, ctx);
    const face = hasThrowLos ? facingPlayer : (move.active ? Math.atan2(move.dirX, move.dirZ) : facingPlayer);
    return {
      vx: move.vx + sep.x * spd * 0.28,
      vz: move.vz + sep.z * spd * 0.28,
      targetFacing: face,
    };
  }

  // 2. STRAFE & LOB inside sweet spot (3.8–8.2m with LOS)
  if (dist <= cfg.maxRange && hasThrowLos) {
    g.subState = 'strafe';
    g.escapeTarget = null;
    g.vantageTarget = null;

    if (g.strafeTimer <= 0) {
      g.strafeSign = -g.strafeSign;
      g.strafeTimer = 1.6 + Math.random() * 1.0;
    }

    const invD = 1 / Math.max(0.05, dist);
    const dirToPX = dx * invD;
    const dirToPZ = dz * invD;
    let perpX = -dirToPZ * g.strafeSign;
    let perpZ = dirToPX * g.strafeSign;

    // Flip strafe direction if wall/prop/hazard blocks lateral probe
    const probeX = g.x + perpX * 1.2;
    const probeZ = g.z + perpZ * 1.2;
    if (!navigator.hasClearWalkLane(dungeon, entities, g.x, g.z, probeX, probeZ, g.radius, cfg.hazardWeight)) {
      g.strafeSign = -g.strafeSign;
      perpX = -perpX;
      perpZ = -perpZ;
      g.strafeTimer = 1.4;
      const altX = g.x + perpX * 1.2;
      const altZ = g.z + perpZ * 1.2;
      if (!navigator.hasClearWalkLane(dungeon, entities, g.x, g.z, altX, altZ, g.radius, cfg.hazardWeight)) {
        perpX = 0;
        perpZ = 0;
      }
    }

    // Gentle radial spring toward idealRange (6.0m)
    const rangeErr = (dist - cfg.idealRange) / 2.2;
    const radialWeight = Math.max(-0.55, Math.min(0.55, rangeErr));
    const strafeMult = g.throwPauseTimer > 0 ? 0.25 : 0.68;
    const sep = computeSeparation(g, ctx);

    return {
      vx: (perpX * strafeMult + dirToPX * radialWeight * 0.55) * spd + sep.x * spd * 0.35,
      vz: (perpZ * strafeMult + dirToPZ * radialWeight * 0.55) * spd + sep.z * spd * 0.35,
      targetFacing: facingPlayer,
    };
  }

  // 3. VANTAGE PEEK when blocked by pillar/wall within 9.2m
  if (dist <= 9.2 && !hasThrowLos) {
    g.subState = 'reposition';
    const reachedVantage =
      g.vantageTarget && Math.hypot(g.vantageTarget.x - g.x, g.vantageTarget.z - g.z) < 0.65;
    if (!g.vantageTarget || reachedVantage || g.vantageTimer <= 0 || g.topologyVersion !== navigator.topologyVersion) {
      g.vantageTarget = navigator.findVantageTile(g.x, g.z, player.x, player.z, dungeon, {
        minRange: 4.2,
        idealRange: 6.0,
        maxRange: 7.8,
        hazardWeight: cfg.hazardWeight,
      });
      g.vantageTimer = 0.55;
    }

    const goal = g.vantageTarget || player;
    const move = followPathTo(g, goal.x, goal.z, spd * 0.96, ctx, dt, {
      hazardWeight: cfg.hazardWeight,
      repathInterval: 0.35,
    });
    const sep = computeSeparation(g, ctx);
    if (move.active) {
      return {
        vx: move.vx + sep.x * spd * 0.3,
        vz: move.vz + sep.z * spd * 0.3,
        targetFacing: Math.atan2(move.dirX, move.dirZ),
      };
    }
  }

  // 4. ADVANCE toward firing range via A*
  g.subState = 'advance';
  g.vantageTarget = null;
  const move = followPathTo(g, player.x, player.z, spd * 0.95, ctx, dt, {
    hazardWeight: cfg.hazardWeight,
    repathInterval: 0.35,
  });
  const sep = computeSeparation(g, ctx);
  if (!move.active) return { vx: 0, vz: 0, targetFacing: facingPlayer };
  return {
    vx: move.vx + sep.x * spd * 0.3,
    vz: move.vz + sep.z * spd * 0.3,
    targetFacing: Math.atan2(move.dirX, move.dirZ),
  };
}

function updateBruteChase(g, player, dx, dz, dist, spd, cfg, ctx, dt) {
  const navigator = ctx.navigator;
  const dungeon = ctx.dungeon;
  const entities = ctx.entities;
  const meleeRange = g.radius + player.radius + 0.22;
  const facingPlayer = Math.atan2(dx, dz);

  g.chargeCooldown = Math.max(0, (g.chargeCooldown || 0) - dt);

  if (g.chargePhase === 'windup') {
    g.subState = 'windup';
    g.chargeTimer -= dt;
    // Lightly track player only during the first 0.25s of the telegraph
    if (g.chargeTimer > 0.30 && dist > 0.1) {
      const targetDirAng = Math.atan2(dx, dz);
      const curAng = Math.atan2(g.chargeDirX, g.chargeDirZ);
      const nextAng = turnToward(curAng, targetDirAng, 3.2 * dt);
      g.chargeDirX = Math.sin(nextAng);
      g.chargeDirZ = Math.cos(nextAng);
    }
    const damp = Math.exp(-12 * dt);
    g.moveVelX *= damp;
    g.moveVelZ *= damp;
    if (g.chargeTimer <= 0) {
      g.chargePhase = 'charge';
      g.chargeTimer = 0.85;
      ctx.onBruteChargeStart?.(g);
    }
    return {
      vx: g.moveVelX,
      vz: g.moveVelZ,
      targetFacing: Math.atan2(g.chargeDirX, g.chargeDirZ),
      overrideTurnRate: 8.0,
      useRawVel: true,
    };
  }

  if (g.chargePhase === 'charge') {
    g.subState = 'charge';
    g.chargeTimer -= dt;
    // Very low angular tracking so the player can sidestep!
    const curAng = Math.atan2(g.chargeDirX, g.chargeDirZ);
    const nextAng = turnToward(curAng, facingPlayer, cfg.chargeTurnRate * dt);
    g.chargeDirX = Math.sin(nextAng);
    g.chargeDirZ = Math.cos(nextAng);

    if (dist <= meleeRange) {
      if ((g.meleeAnimCooldown || 0) <= 0) {
        g.animator?.triggerAttack?.(0.67);
        g.meleeAnimCooldown = 0.85;
      }
      ctx.onMeleeHit?.(g, 1);
      g.chargePhase = 'recover';
      g.chargeTimer = 0.60;
      g.chargeCooldown = 4.6;
      return {
        vx: g.chargeDirX * spd * 0.22,
        vz: g.chargeDirZ * spd * 0.22,
        targetFacing: nextAng,
        overrideTurnRate: cfg.chargeTurnRate,
        useRawVel: true,
      };
    }

    if (g.chargeTimer <= 0) {
      g.chargePhase = 'recover';
      g.chargeTimer = 0.60;
      g.chargeCooldown = 4.6;
    }

    const chargeSpd = spd * 1.95;
    g.moveVelX = g.chargeDirX * chargeSpd;
    g.moveVelZ = g.chargeDirZ * chargeSpd;
    return {
      vx: g.moveVelX,
      vz: g.moveVelZ,
      targetFacing: nextAng,
      overrideTurnRate: cfg.chargeTurnRate,
      useRawVel: true,
    };
  }

  if (g.chargePhase === 'recover') {
    g.subState = 'recover';
    g.chargeTimer -= dt;
    if (g.chargeTimer <= 0) {
      g.chargePhase = 'none';
    }
    const desiredX = (dx / Math.max(0.05, dist)) * spd * 0.22;
    const desiredZ = (dz / Math.max(0.05, dist)) * spd * 0.22;
    return { vx: desiredX, vz: desiredZ, targetFacing: facingPlayer };
  }

  // Trigger bull-rush down a clear lane
  if (
    g.chargeCooldown <= 0 &&
    dist >= 3.2 &&
    dist <= 7.2 &&
    navigator.hasClearWalkLane(dungeon, entities, g.x, g.z, player.x, player.z, g.radius, 0)
  ) {
    g.chargePhase = 'windup';
    g.chargeTimer = 0.55;
    g.chargeDirX = dx / dist;
    g.chargeDirZ = dz / dist;
    g.subState = 'windup';
    ctx.onBruteWindup?.(g);
    return { vx: 0, vz: 0, targetFacing: facingPlayer, overrideTurnRate: 8.0 };
  }

  if (dist <= meleeRange) {
    g.subState = 'melee';
    if ((g.meleeAnimCooldown || 0) <= 0) {
      g.animator?.triggerAttack?.(0.67);
      g.meleeAnimCooldown = 0.90;
    }
    ctx.onMeleeHit?.(g, 1);
    return { vx: 0, vz: 0, targetFacing: facingPlayer };
  }

  // Direct center-lane A* march
  g.subState = 'march';
  const move = followPathTo(g, player.x, player.z, spd, ctx, dt, {
    hazardWeight: cfg.hazardWeight,
    repathInterval: 0.35,
  });
  const sep = computeSeparation(g, ctx);
  if (!move.active) return { vx: 0, vz: 0, targetFacing: facingPlayer };
  return {
    vx: move.vx + sep.x * spd * 0.18,
    vz: move.vz + sep.z * spd * 0.18,
    targetFacing: Math.atan2(move.dirX, move.dirZ),
  };
}

/**
 * Update movement decision & facing for Grunt, Bomber, or Brute.
 * Returns { moveX, moveZ, facing, moving, chargeWindup, charging, roleStyle }.
 */
export function updateGoblinMovement(g, player, ctx, dt, time) {
  if (!Array.isArray(g.path)) {
    initGoblinAIState(g);
  }
  const cfg = GOBLIN_ROLE_CONFIG[g.type] || GOBLIN_ROLE_CONFIG.goblin_grunt;
  const gRooted = (g.rootedTimer || 0) > 0;
  const gSlow = (ctx.traps?.getSpeedMultiplier?.(g.x, g.z) ?? 1.0) * (ctx.gasSlowAt?.(g.x, g.z) ?? 1.0);
  const spd = g.speed * gSlow;

  const dx = player.x - g.x;
  const dz = player.z - g.z;
  const dist = Math.hypot(dx, dz);

  if (gRooted) {
    g.chargePhase = 'none';
    g.moveVelX = 0;
    g.moveVelZ = 0;
    g.subState = 'rooted';
    g.isMoving = false;
    return { moveX: 0, moveZ: 0, facing: g.facing, moving: false, chargeWindup: false, charging: false, roleStyle: cfg.roleStyle };
  }

  let desiredX = 0;
  let desiredZ = 0;
  let targetFacing = g.facing;
  let overrideTurnRate = null;
  let useRawVel = false;

  const dodge = computeProjectileDodge(g, ctx, cfg);
  if (dodge.panicked) {
    g.subState = 'dodge';
    desiredX = dodge.dirX * spd * 1.12;
    desiredZ = dodge.dirZ * spd * 1.12;
    targetFacing = Math.atan2(dodge.dirX, dodge.dirZ);
    if ((g.panicCooldown || 0) <= 0) {
      g.panicCooldown = 4.0;
      ctx.onPanicBanter?.(g);
    }
  } else {
    // Vision / alert transition (LOS-gated beyond hearing radius)
    if (g.aiState === 'patrol' || g.aiState === 'return') {
      if (canSpotPlayer(g, player, ctx.navigator, ctx.dungeon, cfg)) {
        ctx.onAlert?.(g, player.x, player.z, true);
      }
    }

    if (g.aiState === 'patrol') {
      g.subState = 'patrol';
      const p = stepPatrol(g, spd * cfg.patrolMult, cfg, ctx, dt, time);
      desiredX = p.vx;
      desiredZ = p.vz;
      targetFacing = p.targetFacing;
      g.patrolBanterTimer = (g.patrolBanterTimer ?? 6.0) - dt;
      if (g.patrolBanterTimer <= 0) {
        g.patrolBanterTimer = 8.0 + Math.random() * 10.0;
        if (dist < 14.0) ctx.onPatrolBanter?.(g);
      }
    } else if (g.aiState === 'alert') {
      g.subState = 'alert';
      g.alertTimer -= dt;
      targetFacing = Math.atan2(dx, dz);
      if (g.alertTimer <= 0) {
        g.aiState = 'chase';
        g.loseSightTimer = 0;
      }
    } else if (g.aiState === 'chase') {
      const hasLos = ctx.navigator.hasVisualLos(ctx.dungeon, g.x, g.z, player.x, player.z, 0.16);
      if (dist > 16.0 && !hasLos) {
        g.loseSightTimer = (g.loseSightTimer || 0) + dt;
        if (g.loseSightTimer > 4.5) {
          g.aiState = 'return';
          g.loseSightTimer = 0;
          g.chargePhase = 'none';
          clearPath(g);
        }
      } else {
        g.loseSightTimer = 0;
      }

      let res;
      if (g.type === 'goblin_bomber') {
        res = updateBomberChase(g, player, dx, dz, dist, spd, cfg, ctx, dt);
      } else if (g.type === 'goblin_brute') {
        res = updateBruteChase(g, player, dx, dz, dist, spd, cfg, ctx, dt);
      } else {
        res = updateGruntChase(g, player, dx, dz, dist, spd, cfg, ctx, dt, time);
      }
      desiredX = res.vx;
      desiredZ = res.vz;
      targetFacing = res.targetFacing;
      overrideTurnRate = res.overrideTurnRate ?? null;
      useRawVel = Boolean(res.useRawVel);
    } else if (g.aiState === 'return') {
      g.subState = 'return';
      const wp = (g.patrol && g.patrol[g.patrolIdx % g.patrol.length]) || { x: g.homeX, z: g.homeZ };
      const wd = Math.hypot(wp.x - g.x, wp.z - g.z);
      if (wd < 0.65) {
        g.aiState = 'patrol';
        g.waitTimer = 1.0 + Math.random() * 0.8;
        clearPath(g);
      } else {
        const move = followPathTo(g, wp.x, wp.z, spd * cfg.returnMult, ctx, dt, {
          hazardWeight: cfg.hazardWeight,
          repathInterval: 0.5,
        });
        if (move.active) {
          desiredX = move.vx;
          desiredZ = move.vz;
          targetFacing = Math.atan2(move.dirX, move.dirZ);
        } else {
          g.aiState = 'patrol';
          g.waitTimer = 0.6;
        }
      }
    }
  }

  // Gentle low-cover nudging & stuck recovery (skip during Brute bull-rush)
  const isCharging = g.type === 'goblin_brute' && g.chargePhase === 'charge';
  if (!isCharging && Math.hypot(desiredX, desiredZ) > 0.2) {
    const nudge = computeBlockerNudge(g, ctx.entities);
    desiredX += nudge.x * spd * 0.35;
    desiredZ += nudge.z * spd * 0.35;
  }

  const recovery = updateStuckRecovery(g, Math.hypot(desiredX, desiredZ), dt, ctx.navigator);
  desiredX += recovery.x * spd * 0.5;
  desiredZ += recovery.z * spd * 0.5;

  // Apply weighty inertia for Brute vs crisp responsiveness for Grunt/Bomber
  let moveX = desiredX;
  let moveZ = desiredZ;
  if (g.type === 'goblin_brute' && !useRawVel) {
    const blend = 1 - Math.exp(-(cfg.accelRate || 5.5) * dt);
    g.moveVelX += (desiredX - g.moveVelX) * blend;
    g.moveVelZ += (desiredZ - g.moveVelZ) * blend;
    moveX = g.moveVelX;
    moveZ = g.moveVelZ;
  } else {
    g.moveVelX = moveX;
    g.moveVelZ = moveZ;
  }

  const turnRate = overrideTurnRate ?? cfg.turnRate;
  g.facing = turnToward(g.facing, targetFacing, turnRate * dt);
  g.isMoving = Math.hypot(moveX, moveZ) > 0.22;

  return {
    moveX,
    moveZ,
    facing: g.facing,
    moving: g.isMoving,
    chargeWindup: g.type === 'goblin_brute' && g.chargePhase === 'windup',
    charging: isCharging,
    roleStyle: cfg.roleStyle,
  };
}

/**
 * Update movement decision & facing for the Lone Goblin Thief.
 */
export function updateThiefMovement(th, player, ctx, dt, time) {
  const cfg = GOBLIN_ROLE_CONFIG.goblin_thief;
  const thRooted = (th.rootedTimer || 0) > 0;
  const slow = (ctx.traps?.getSpeedMultiplier?.(th.x, th.z) ?? 1.0) * (ctx.gasSlowAt?.(th.x, th.z) ?? 1.0);
  const spd = th.speed * slow;

  if (thRooted) {
    th.subState = 'rooted';
    th.moveVelX = 0;
    th.moveVelZ = 0;
    th.isMoving = false;
    return { moveX: 0, moveZ: 0, facing: th.facing, moving: false, roleStyle: cfg.roleStyle };
  }

  th.escapeTimer = Math.max(0, (th.escapeTimer || 0) - dt);

  // Evaluate best coin/gem loot item (prefer gems and safer distance from player)
  const loot = ctx.entities?.loot || [];
  let bestLoot = null;
  let bestLootIdx = -1;
  let bestLootDist = Infinity;
  let bestLootScore = Infinity;
  const scanCap = th.active ? Infinity : 18.0;

  for (let i = 0; i < loot.length; i++) {
    const l = loot[i];
    if (!l || l.age < 0.15 || (l.kind !== 'coin' && l.kind !== 'gem')) continue;
    const dThief = Math.hypot(l.x - th.x, l.z - th.z);
    if (dThief > scanCap) continue;
    const dPlayer = Math.hypot(l.x - player.x, l.z - player.z);
    const score = dThief - (l.kind === 'gem' ? 2.6 : 0) + (dPlayer < 2.8 ? 4.5 : 0);
    if (score < bestLootScore) {
      bestLootScore = score;
      bestLoot = l;
      bestLootIdx = i;
      bestLootDist = dThief;
    }
  }

  const pDist = Math.hypot(player.x - th.x, player.z - th.z);
  if (pDist < 9.5 || bestLoot) th.active = true;

  let moveX = 0;
  let moveZ = 0;
  let targetFacing = th.facing;

  const dodge = computeProjectileDodge(th, ctx, cfg);
  if (dodge.panicked) {
    th.aiState = 'dodge';
    th.subState = 'dodge';
    moveX = dodge.dirX * spd * 1.16;
    moveZ = dodge.dirZ * spd * 1.16;
    targetFacing = Math.atan2(dodge.dirX, dodge.dirZ);
  } else {
    const grabUrgent = bestLoot && bestLootDist < 1.6;
    if (pDist < cfg.fleeDist && !grabUrgent) {
      th.aiState = 'flee';
      th.subState = 'flee';
      const reachedEscape =
        th.escapeTarget && Math.hypot(th.escapeTarget.x - th.x, th.escapeTarget.z - th.z) < 0.75;
      if (!th.escapeTarget || reachedEscape || th.escapeTimer <= 0 || th.topologyVersion !== ctx.navigator.topologyVersion) {
        const vm = Math.hypot(th.moveVelX || 0, th.moveVelZ || 0);
        th.escapeTarget = ctx.navigator.findEscapeTile(th.x, th.z, player.x, player.z, ctx.dungeon, {
          preferHighConnectivity: true,
          hazardWeight: cfg.hazardWeight,
          maxSteps: 14,
          prevDirX: vm > 0.1 ? th.moveVelX / vm : 0,
          prevDirZ: vm > 0.1 ? th.moveVelZ / vm : 0,
        });
        th.escapeTimer = 0.45;
      }

      let move = { vx: 0, vz: 0, dirX: 0, dirZ: 0, active: false };
      if (th.escapeTarget) {
        move = followPathTo(th, th.escapeTarget.x, th.escapeTarget.z, spd, ctx, dt, {
          hazardWeight: cfg.hazardWeight,
          repathInterval: 0.25,
        });
      }
      if (!move.active) {
        const away = pickBestDodgeDir(th, player.x, player.z, ctx, cfg);
        move = { vx: away.dirX * spd, vz: away.dirZ * spd, dirX: away.dirX, dirZ: away.dirZ, active: true };
      }

      // Playful open-space zig-zag weave
      let weaveX = 0;
      let weaveZ = 0;
      const perpX = -move.dirZ;
      const perpZ = move.dirX;
      const weaveAmt = Math.sin(time * 7.5 + (th.phase || 0)) * 0.22;
      const sideProbeX = th.x + perpX * Math.sign(weaveAmt || 1) * 0.9;
      const sideProbeZ = th.z + perpZ * Math.sign(weaveAmt || 1) * 0.9;
      if (ctx.navigator.hasClearWalkLane(ctx.dungeon, ctx.entities, th.x, th.z, sideProbeX, sideProbeZ, th.radius, cfg.hazardWeight)) {
        weaveX = perpX * weaveAmt * spd;
        weaveZ = perpZ * weaveAmt * spd;
      }

      moveX = move.vx + weaveX;
      moveZ = move.vz + weaveZ;
      targetFacing = Math.atan2(moveX, moveZ);

      if ((th.fleeCooldown || 0) <= 0) {
        th.fleeCooldown = 5.0;
        ctx.onThiefFleeBanter?.(th);
      }
    } else if (bestLoot) {
      th.aiState = 'loot';
      th.subState = 'snatch';
      th.escapeTarget = null;
      const move = followPathTo(th, bestLoot.x, bestLoot.z, spd * 1.02, ctx, dt, {
        hazardWeight: cfg.hazardWeight,
        repathInterval: 0.28,
      });
      if (move.active) {
        moveX = move.vx;
        moveZ = move.vz;
        targetFacing = Math.atan2(move.dirX, move.dirZ);
      } else {
        const ldx = bestLoot.x - th.x;
        const ldz = bestLoot.z - th.z;
        const ld = Math.max(0.05, bestLootDist);
        moveX = (ldx / ld) * spd;
        moveZ = (ldz / ld) * spd;
        targetFacing = Math.atan2(ldx, ldz);
      }

      if (bestLootDist < 0.85 && bestLootIdx >= 0) {
        ctx.onThiefSteal?.(th, bestLootIdx);
      }
    } else {
      th.aiState = 'patrol';
      th.subState = 'patrol';
      th.escapeTarget = null;
      const p = stepPatrol(th, spd * cfg.patrolMult, cfg, ctx, dt, time);
      moveX = p.vx;
      moveZ = p.vz;
      targetFacing = p.targetFacing;
    }
  }

  const nudge = computeBlockerNudge(th, ctx.entities);
  moveX += nudge.x * spd * 0.28;
  moveZ += nudge.z * spd * 0.28;

  const recovery = updateStuckRecovery(th, Math.hypot(moveX, moveZ), dt, ctx.navigator);
  moveX += recovery.x * spd * 0.45;
  moveZ += recovery.z * spd * 0.45;

  th.moveVelX = moveX;
  th.moveVelZ = moveZ;
  th.facing = turnToward(th.facing, targetFacing, cfg.turnRate * dt);
  th.isMoving = Math.hypot(moveX, moveZ) > 0.25;

  return { moveX, moveZ, facing: th.facing, moving: th.isMoving, roleStyle: cfg.roleStyle };
}

/**
 * Shared A* pathing for the Kiln Overseer mini-boss.
 */
export function updateBossPathing(b, targetX, targetZ, spd, ctx, dt) {
  const move = followPathTo(b, targetX, targetZ, spd, ctx, dt, {
    hazardWeight: 0.1,
    repathInterval: 0.35,
  });
  const targetFacing = move.active
    ? Math.atan2(move.dirX, move.dirZ)
    : Math.atan2(targetX - b.x, targetZ - b.z);
  b.facing = turnToward(b.facing, targetFacing, 4.2 * dt);
  return { moveX: move.vx, moveZ: move.vz, facing: b.facing, active: move.active };
}
