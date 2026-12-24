import * as THREE from 'three';
import { isSmoothAnimation } from './animTiming.js';

/**
 * Deterministic inspection & automated screenshot hook (`window.__GAME_DEBUG__`)
 * used for Nano Banana visual target passes, 4-view Art Director Critic checks, and Playwright tests.
 */
export function attachDebugApi(ctx) {
  let overrideCam = null;
  let isWireframe = false;
  const wireframeMat = new THREE.MeshBasicMaterial({ color: 0x58c4ea, wireframe: true, transparent: true, opacity: 0.42 });

  const countPointLights = () => {
    let total = 0;
    let visible = 0;
    ctx.scene.traverse((obj) => {
      if (obj.isPointLight) {
        total++;
        if (obj.visible) visible++;
      }
    });
    return { total, visible };
  };

  const setWireframe = (flag) => {
    isWireframe = flag;
    if (ctx.dungeon.plinth) ctx.dungeon.plinth.visible = !flag;
    if (flag) {
      ctx.scene.overrideMaterial = wireframeMat;
      ctx.scene.background = new THREE.Color(0x0b1019);
    } else {
      ctx.scene.overrideMaterial = null;
      ctx.scene.background = new THREE.Color(0x13111a);
    }
    ctx.markRenderDirty?.(true);
  };

  const setCleanMode = (flag) => {
    document.body.classList.toggle('clean-capture', flag);
    ctx.entities.setCleanMode(flag);
    if (ctx.setCleanModeExtra) ctx.setCleanModeExtra(flag);
  };

  const setCameraPreset = (preset) => {
    const p = ctx.entities.player;
    const focusX = p ? p.x : 0;
    const focusZ = p ? p.z : 0;
    const layout = ctx.dungeon.layout;

    if (preset === 'gameplay') {
      overrideCam = null;
      return;
    }

    if (preset === 'overview') {
      const cw = ctx.dungeon.crackedWalls && ctx.dungeon.crackedWalls.find((w) => !w.destroyed);
      let tx = focusX + 2.8;
      let tz = focusZ - 0.6;
      if (cw && Math.hypot(cw.x - focusX, cw.z - focusZ) < 16) {
        tx = (focusX + cw.x) * 0.5 + 0.8;
        tz = (focusZ + cw.z) * 0.5;
      }
      overrideCam = {
        pos: new THREE.Vector3(tx - 8.2, 8.2, tz + 10.6),
        target: new THREE.Vector3(tx, 0.75, tz),
      };
    } else if (preset === 'closeup') {
      overrideCam = {
        pos: new THREE.Vector3(focusX + 2.6, 4.8, focusZ + 4.8),
        target: new THREE.Vector3(focusX + 0.5, 0.55, focusZ - 0.1),
      };
    } else if (preset === 'closeup_protagonist') {
      const facing = p?.facing ?? 0;
      const sideAng = facing + Math.PI * 0.36;
      const dist = 3.25;
      overrideCam = {
        pos: new THREE.Vector3(focusX + Math.sin(sideAng) * dist, 1.52, focusZ + Math.cos(sideAng) * dist),
        target: new THREE.Vector3(focusX, 0.80, focusZ),
      };
    } else if (preset === 'lowangle') {
      overrideCam = {
        pos: new THREE.Vector3(focusX + 1.4, 0.42, focusZ + 3.2),
        target: new THREE.Vector3(focusX + 2.4, 0.55, focusZ - 0.5),
      };
    } else if (preset === 'action') {
      overrideCam = {
        pos: new THREE.Vector3(focusX - 3.6, 6.8, focusZ + 9.2),
        target: new THREE.Vector3(focusX + 3.2, 0.90, focusZ - 0.2),
      };
    } else if (preset === 'room_blast' || preset === 'room3') {
      const targetRoom =
        (layout && layout.rooms && layout.rooms.find((r) => r.destroyed)) ||
        (layout && layout.rooms && layout.rooms.find((r) => r.destructible)) ||
        (layout && layout.rooms && layout.rooms[0]);
      if (targetRoom && layout) {
        const cx = (targetRoom.x0 + targetRoom.x1) * 0.5;
        const cz = (targetRoom.z0 + targetRoom.z1) * 0.5;
        const c = layout.toWorld(cx, cz);
        overrideCam = {
          pos: new THREE.Vector3(c.x - 7.6, 8.4, c.z + 9.4),
          target: new THREE.Vector3(c.x, 0.55, c.z),
        };
      } else {
        overrideCam = {
          pos: new THREE.Vector3(focusX - 7.6, 8.4, focusZ + 9.4),
          target: new THREE.Vector3(focusX, 0.55, focusZ),
        };
      }
    } else if (preset === 'chest_open' && ctx.entities.chests && ctx.entities.chests.length > 0) {
      const opened = ctx.entities.chests.find((c) => c.opened);
      let ch = opened;
      if (!ch) {
        ch = ctx.entities.chests[0];
        let bestD = Infinity;
        for (const c of ctx.entities.chests) {
          const d = Math.hypot(c.x - focusX, c.z - focusZ);
          if (d < bestD) { bestD = d; ch = c; }
        }
      }
      const rotY = ch.mesh ? ch.mesh.rotation.y : 0;
      const fwdX = Math.sin(rotY);
      const fwdZ = Math.cos(rotY);
      overrideCam = {
        pos: new THREE.Vector3(ch.x + fwdX * 3.0 + 1.0, 2.75, ch.z + fwdZ * 3.0 + 1.0),
        target: new THREE.Vector3(ch.x, 0.55, ch.z),
      };
    } else if (preset === 'pentagram' && ctx.entities.traps?.traps?.length > 0) {
      const tr = ctx.entities.traps.traps.find((t) => t.type === 'pentagram') || ctx.entities.traps.traps[0];
      overrideCam = {
        pos: new THREE.Vector3(tr.x + 0.8, 5.4, tr.z + 2.4),
        target: new THREE.Vector3(tr.x, 0.2, tr.z),
      };
    } else if (preset === 'blocker' && ctx.entities.blockers && ctx.entities.blockers.length > 0) {
      const b = ctx.entities.blockers[0];
      overrideCam = {
        pos: new THREE.Vector3(b.x + 2.2, 3.8, b.z + 3.0),
        target: new THREE.Vector3(b.x, 0.45, b.z),
      };
    } else if (preset === 'alchemy' && ctx.entities.tables && ctx.entities.tables.length > 0) {
      const t = ctx.entities.tables[0];
      overrideCam = {
        pos: new THREE.Vector3(t.x + 2.4, 4.2, t.z + 3.4),
        target: new THREE.Vector3(t.x, 0.55, t.z),
      };
    } else if (preset === 'portal' && ctx.dungeon.exitPos) {
      const ex = ctx.dungeon.exitPos;
      overrideCam = {
        pos: new THREE.Vector3(ex.x + 2.6, 5.2, ex.z + 4.4),
        target: new THREE.Vector3(ex.x, 0.6, ex.z),
      };
    } else if (preset === 'special') {
      const srState = ctx.entities.specialRooms?.getDebugState?.() || null;
      let cx = srState?.worldX;
      let cz = srState?.worldZ;
      if (!Number.isFinite(cx) || !Number.isFinite(cz)) {
        const srLayout = layout?.specialRoom;
        if (srLayout && layout?.toWorld) {
          const w = layout.toWorld(srLayout.centerTx, srLayout.centerTz);
          cx = w.x;
          cz = w.z;
        }
      }
      if (Number.isFinite(cx) && Number.isFinite(cz)) {
        overrideCam = {
          pos: new THREE.Vector3(cx - 6.8, 7.6, cz + 8.4),
          target: new THREE.Vector3(cx, 0.65, cz),
        };
      }
    } else if (preset === 'thief' && ctx.entities.thief) {
      const th = ctx.entities.thief;
      overrideCam = {
        pos: new THREE.Vector3(th.x + 3.2, 6.2, th.z + 4.8),
        target: new THREE.Vector3(th.x, 0.5, th.z),
      };
    } else if (preset === 'boss' && ctx.entities.boss) {
      const bs = ctx.entities.boss;
      overrideCam = {
        pos: new THREE.Vector3(bs.x + 3.8, 5.4, bs.z + 5.8),
        target: new THREE.Vector3(bs.x, 0.9, bs.z),
      };
    } else if ((preset === 'king' || preset === 'throne') && ctx.entities.boss) {
      const bs = ctx.entities.boss;
      overrideCam = {
        pos: new THREE.Vector3(bs.x - 5.2, 5.4, bs.z + 6.4),
        target: new THREE.Vector3(bs.x, 1.25, bs.z),
      };
    } else if (preset === 'relic' && ctx.entities.goldenRelic) {
      const gr = ctx.entities.goldenRelic;
      overrideCam = {
        pos: new THREE.Vector3(gr.x - 2.6, 2.8, gr.z + 3.4),
        target: new THREE.Vector3(gr.x, 0.55, gr.z),
      };
    } else if (preset === 'anvil' && ctx.entities.sovereignAnvil) {
      const an = ctx.entities.sovereignAnvil;
      overrideCam = {
        pos: new THREE.Vector3(an.x - 2.6, 3.6, an.z + 3.8),
        target: new THREE.Vector3(an.x, 0.65, an.z),
      };
    } else if (preset === 'heal' && ctx.entities.healingPotion) {
      const hp = ctx.entities.healingPotion;
      overrideCam = {
        pos: new THREE.Vector3(hp.x + 2.4, 4.8, hp.z + 4.0),
        target: new THREE.Vector3(hp.x, 0.45, hp.z),
      };
    } else if (
      (preset === 'trap' || preset === 'trap_spikes' || preset === 'trap_flame' || preset === 'trap_goo') &&
      ctx.entities.traps && ctx.entities.traps.traps && ctx.entities.traps.traps.length > 0
    ) {
      const wantedType = preset.startsWith('trap_') ? preset.slice(5) : null;
      const tr = (wantedType && ctx.entities.traps.traps.find((t) => t.type === wantedType)) || ctx.entities.traps.traps[0];
      overrideCam = {
        pos: new THREE.Vector3(tr.x + 0.6, 5.4, tr.z + 1.9),
        target: new THREE.Vector3(tr.x, 0.25, tr.z),
      };
    } else if (preset === 'wide_diorama' && layout) {
      const scale = Math.max(1, (layout.W || 30) / 30, (layout.H || 20) / 20);
      overrideCam = {
        pos: new THREE.Vector3(-4.0 * scale, 22.0 * scale, 28.0 * scale),
        target: new THREE.Vector3(0, 0.4, 0),
      };
    }

    if (overrideCam) {
      ctx.camera.position.copy(overrideCam.pos);
      ctx.camera.lookAt(overrideCam.target);
    }
    ctx.markRenderDirty?.(true);
  };

  const triggerShowcaseExplosion = () => {
    const p = ctx.entities.player;
    const tx = (p ? p.x : 0) + 4.2;
    const tz = (p ? p.z : 0) + 0.4;
    ctx.entities.detonateAt(tx, tz, 3.2, 55, 'breach', true, false);
    ctx.entities.detonateAt(tx - 1.4, tz - 0.8, 2.2, 35, 'ember', false, false);
    ctx.effects.update(0.08, ctx.camera);
    ctx.markRenderDirty?.(true);
  };

  const triggerRoomCollapse = (roomId = null) => {
    const rooms = (ctx.dungeon.layout && ctx.dungeon.layout.rooms) || [];
    const room =
      (roomId != null ? rooms.find((r) => r.id === roomId) : null) ||
      rooms.find((r) => r.destructible && !r.destroyed) ||
      rooms.find((r) => r.destructible);
    if (!room) return false;
    const ok = ctx.dungeon.detonateRoom(room.id, () => {
      ctx.entities.stats.roomsDestroyed++;
    });
    if (ok) {
      ctx.perfMonitor?.recordEvent?.(`room_collapse:${room.id}`);
      ctx.markRenderDirty?.(true);
    }
    ctx.effects.update(0.08, ctx.camera);
    return ok;
  };

  const breachFirstSecretWall = () => {
    const cw = (ctx.dungeon.crackedWalls || []).find((w) => !w.destroyed);
    const before = countPointLights();
    if (!cw) {
      return { breached: false, pointLightsBefore: before.total, pointLightsAfter: before.total, breachMs: 0 };
    }
    const t0 = performance.now();
    const breached = ctx.dungeon.damageCrackedWall(cw, 999, true);
    if (breached) {
      ctx.entities.stats.wallsBreached++;
      ctx.banter?.trigger('wall_breach', ctx.entities.player);
    }
    ctx.lighting?.update(
      ctx.camera.position,
      0.5,
      ctx.dungeon.torches,
      ctx.effects.flashPower,
      ctx.dungeon.crackedWalls,
    );
    ctx.effects.update(0.016, ctx.camera);
    ctx.markRenderDirty?.(true);
    const breachMs = performance.now() - t0;
    ctx.recordBreachFrameMs?.(breachMs);
    ctx.perfMonitor?.recordEvent?.(`wall_breach (${Math.round(breachMs)}ms)`);
    const after = countPointLights();
    return {
      breached,
      pointLightsBefore: before.total,
      pointLightsAfter: after.total,
      breachMs: Number(breachMs.toFixed(3)),
      wallPos: { x: cw.x, z: cw.z },
    };
  };

  const openNearestChest = () => {
    const chests = ctx.entities.chests || [];
    const unopened = chests.filter((c) => !c.opened);
    if (!unopened.length) return false;
    const p = ctx.entities.player;
    const px = p ? p.x : 0;
    const pz = p ? p.z : 0;
    let target = unopened[0];
    let bestScore = Infinity;
    for (const c of unopened) {
      const d = Math.hypot(c.x - px, c.z - pz);
      const rotY = c.mesh ? c.mesh.rotation.y : 0;
      // Slight preference for gilded chests & clean unobstructed distance
      const score = d - (c.type === 'chest_gilded' ? 1.5 : 0);
      if (Number.isFinite(rotY) && score < bestScore) {
        bestScore = score;
        target = c;
      }
    }
    ctx.entities.nearestInteractChest = target;
    return ctx.entities.interactChest();
  };

  const descendFloor = () => {
    if (typeof ctx.descendFloor === 'function') {
      return ctx.descendFloor();
    }
    return null;
  };

  const throwGasTest = () => {
    const p = ctx.entities.player;
    if (!p) return false;
    return ctx.entities.throwPotion(p.x + 2.4, p.z, 'gas', false);
  };

  const triggerPentagramTest = () => {
    const traps = ctx.entities.traps?.traps || [];
    const tr = traps.find((t) => t.type === 'pentagram');
    const p = ctx.entities.player;
    if (!tr || !p) return { ok: false };
    p.x = tr.x;
    p.z = tr.z;
    p.mesh.position.set(tr.x, 0, tr.z);
    if (ctx.entities.traps?.update) {
      ctx.entities.traps.update(0.05, 1.0, p, ctx.entities.goblins, {
        onRootEntity: (ent, dur = 5.0) => {
          ent.rootedTimer = Math.max(ent.rootedTimer || 0, dur);
        },
      });
    }
    return { ok: true, trapPos: { x: tr.x, z: tr.z }, rootedTimer: p.rootedTimer || 0 };
  };

  const disarmTrapsTest = () => ctx.entities.useWardKit?.() ?? false;

  const openAlchemyStation = () => {
    ctx.openAlchemyModal?.();
    return true;
  };

  const openRecipeBook = () => {
    ctx.openHelpTab?.('recipes');
    return true;
  };

  const triggerExitScreen = () => {
    ctx.exitToDesktop?.();
    return true;
  };

  const quitToTitle = () => {
    ctx.quitToTitle?.();
    return true;
  };

  const spawnTestCoinsNearThief = (count = 5) => {
    const anchor = (ctx.entities.thief && !ctx.entities.thief.dead)
      ? ctx.entities.thief
      : ctx.entities.player;
    if (!anchor) return false;
    const tx = anchor.x + 1.4;
    const tz = anchor.z + 0.6;
    ctx.entities.spawnLoot(tx, tz, count, 0, 0.9);
    return { x: tx, z: tz, count };
  };

  const interactChest = () => ctx.entities.interactChest();

  const teleportPlayerToTile = (tx, tz) => {
    const p = ctx.dungeon.layout.toWorld(tx, tz);
    if (ctx.entities.player) {
      ctx.entities.player.x = p.x;
      ctx.entities.player.z = p.z;
      ctx.entities.player.mesh.position.set(p.x, 0, p.z);
    }
  };

  const triggerSpecialTest = (mode = 'ignite') => {
    const srm = ctx.entities.specialRooms;
    if (!srm) return null;
    const st = srm.getDebugState?.();
    if (!st) return null;
    if (mode === 'temper' || mode === 'interact') {
      if (st.type === 'master_kiln' && !st.tempered) {
        srm.applyKilnTemper?.('ember_dmg');
      }
    } else {
      srm.onPotionLanded?.(st.worldX, st.worldZ, 'gas');
    }
    return srm.getDebugState?.() || null;
  };

  const getTrapSummary = () => (
    ctx.entities.traps?.getDebugSummary?.() || {
      count: 0,
      types: { spikes: 0, flame: 0, goo: 0, pentagram: 0 },
      disarmedCount: 0,
      activeStates: [],
    }
  );

  const triggerTestBanter = () => {
    if (ctx.entities.player) {
      ctx.banter?.say(ctx.entities.player, 'Fresh clay, fresh mayhem!', 'alchemist');
    }
    if (ctx.entities.thief && !ctx.entities.thief.dead) {
      ctx.banter?.say(ctx.entities.thief, 'Hehehe, shiny coins!', 'thief');
    }
    return ctx.banter?.getActiveCount?.() ?? 0;
  };

  const readNodeEuler = (node) => {
    if (!node || !node.rotation) return null;
    return {
      x: Number(node.rotation.x.toFixed(4)),
      y: Number(node.rotation.y.toFixed(4)),
      z: Number(node.rotation.z.toFixed(4)),
    };
  };

  const triggerThrowAnim = (dur = 0.42) => {
    const p = ctx.entities.player;
    if (!p) return false;
    p.throwAnim = dur;
    p.animator?.triggerThrow(dur);
    return true;
  };

  const getState = () => {
    const pl = countPointLights();
    const traps = getTrapSummary();
    const hp = ctx.entities.healingPotion;
    const th = ctx.entities.thief;
    const gobs = ctx.entities.goblins || [];
    const chests = ctx.entities.chests || [];
    const cws = ctx.dungeon.crackedWalls || [];
    const metrics = ctx.getPerfMetrics ? ctx.getPerfMetrics() : { maxFrameMs: 0, lastBreachFrameMs: 0 };
    const pState = ctx.entities.getPotionsState ? ctx.entities.getPotionsState() : null;
    const rawNearestTrap = (ctx.entities.player && ctx.entities.traps?.getNearestActiveTrap)
      ? ctx.entities.traps.getNearestActiveTrap(ctx.entities.player.x, ctx.entities.player.z)
      : null;
    const rawReagents = ctx.entities.player?.reagents || pState?.reagents || {};
    const reagents = {
      sulfur: rawReagents.sulfur ?? 0,
      moss: rawReagents.moss ?? 0,
      iron: rawReagents.iron ?? 0,
      aether: rawReagents.aether ?? 0,
    };
    const voiceAssigns = ctx.voice?.getVoiceAssignments?.() || null;
    const uniqueGameplayVoices = voiceAssigns
      ? new Set(['alchemist', 'goblin', 'bomber', 'brute', 'thief'].map((k) => voiceAssigns[k]).filter(Boolean)).size
      : 0;
    const boss = ctx.entities.boss || null;

    return {
      started: ctx.getStarted(),
      introActive: ctx.getIntroActive ? ctx.getIntroActive() : false,
      paused: ctx.getPaused ? ctx.getPaused() : false,
      modalPaused: ctx.getModalPaused ? ctx.getModalPaused() : false,
      runBaseSeed: ctx.getRunBaseSeed ? ctx.getRunBaseSeed() : null,
      seed: ctx.getSeed ? ctx.getSeed() : null,
      floorTheme: ctx.dungeon.layout?.floorTheme || null,
      bossAlive: Boolean(boss && !boss.dead),
      boss: boss
        ? { name: boss.name || 'Kiln Overseer', x: boss.x, z: boss.z, hp: boss.hp, maxHp: boss.maxHp, dead: Boolean(boss.dead) }
        : null,
      voidCapsCount: ctx.dungeon.voidCapsCount || 0,
      minimapVisitedCount: ctx.minimap?.getVisitedCount?.() ?? 0,
      uniqueGameplayVoices,
      specialRoom: ctx.entities.specialRooms?.getDebugState?.() || null,
      wfcMeta: ctx.dungeon.layout?.wfcMeta || null,
      playerPos: ctx.entities.player
        ? { x: ctx.entities.player.x, z: ctx.entities.player.z, hp: ctx.entities.player.hp, maxHp: ctx.entities.player.maxHp }
        : null,
      playerAnim: ctx.entities.player?.animator?.getState?.() ?? null,
      playerRig: ctx.entities.player?.rig
        ? {
            torso: readNodeEuler(ctx.entities.player.rig.torso),
            head: readNodeEuler(ctx.entities.player.rig.head),
            lArm: readNodeEuler(ctx.entities.player.rig.lArm),
            rArm: readNodeEuler(ctx.entities.player.rig.rArm),
            lLeg: readNodeEuler(ctx.entities.player.rig.lLeg),
            rLeg: readNodeEuler(ctx.entities.player.rig.rLeg),
          }
        : null,
      rootedTimer: Number((ctx.entities.player?.rootedTimer || 0).toFixed(2)),
      carriedHeal: Boolean(ctx.entities.player?.carriedHeal),
      wardKits: ctx.entities.player?.wardKits ?? pState?.wardKits ?? 0,
      reagents,
      overcharged: Boolean(ctx.entities.player?.overcharged),
      reagentPickupsCount: (ctx.entities.reagentPickups || []).filter((r) => !r.picked).length,
      potions: pState,
      healingPotion: hp ? { x: hp.x, z: hp.z, picked: Boolean(hp.picked) } : null,
      thief: th
        ? {
            x: th.x,
            z: th.z,
            hp: th.hp,
            dead: Boolean(th.dead),
            aiState: th.aiState || 'patrol',
            subState: th.subState || th.aiState || 'patrol',
            pathLen: th.path?.length || 0,
            stolenCount: th.stolenLoot ? th.stolenLoot.length : 0,
            lootBagScale: th.lootBag ? Number(th.lootBag.scale.x.toFixed(3)) : null,
          }
        : null,
      goblins: gobs.map((g) => ({
        id: g.speakerId,
        type: g.type,
        x: Number(g.x.toFixed(2)),
        z: Number(g.z.toFixed(2)),
        hp: g.hp,
        dead: Boolean(g.dead),
        aiState: g.aiState,
        subState: g.subState || g.aiState,
        pathLen: g.path?.length || 0,
        moving: Boolean(g.isMoving),
        rooted: Boolean((g.rootedTimer || 0) > 0),
      })),
      patrollingGoblins: gobs.filter((g) => !g.dead && g.aiState === 'patrol').length,
      totalGoblinsAlive: gobs.filter((g) => !g.dead).length,
      trapsCount: traps.count,
      trapTypes: traps.types,
      pentagramCount: traps.types?.pentagram || 0,
      disarmedTrapsCount: traps.disarmedCount || 0,
      gasCloudsCount: ctx.entities.gasClouds ? ctx.entities.gasClouds.length : 0,
      blockersCount: ctx.entities.blockers ? ctx.entities.blockers.length : 0,
      halfWallsCount: ctx.dungeon.halfWallsCount || 0,
      fullWallsCount: ctx.dungeon.fullWallsCount || 0,
      brokenWallsCount: ctx.dungeon.brokenWalls ? ctx.dungeon.brokenWalls.length : 0,
      portalMusicGain: Number((ctx.music?.getGain?.() ?? 0).toFixed(3)),
      trapCueGain: Number((ctx.music?.getTrapCueGain?.() ?? 0).toFixed(3)),
      nearestActiveTrap: rawNearestTrap
        ? { dist: Number(rawNearestTrap.dist.toFixed(2)), type: rawNearestTrap.type, state: rawNearestTrap.state }
        : null,
      exitScreenActive: ctx.getExitActive ? ctx.getExitActive() : false,
      maleVoicesAvailable: ctx.voice?.getAvailableMaleVoices?.() || [],
      voiceAssignments: ctx.voice?.getVoiceAssignments?.() || null,
      activeBubbles: ctx.banter?.getActiveCount?.() ?? 0,
      chestCount: chests.length,
      openedChestsCount: chests.filter((c) => c.opened).length,
      cleanChests: ctx.entities.stats.chestsClean || 0,
      blastedChests: ctx.entities.stats.chestsBlasted || 0,
      crackedWallsCount: cws.length,
      intactCrackedWalls: cws.filter((w) => !w.destroyed).length,
      pointLightCount: pl.total,
      visiblePointLightCount: pl.visible,
      maxFrameMs: Number(metrics.maxFrameMs.toFixed(2)),
      lastBreachFrameMs: Number(metrics.lastBreachFrameMs.toFixed(2)),
      perf: ctx.perfMonitor?.getHudSummary?.() || null,
      perfModalOpen: Boolean(ctx.isPerfModalOpen?.()),
      cameraYaw: ctx.controls.cameraYaw,
      selectedPotion: ctx.controls.selectedPotion,
      settings: {
        cooldownMultiplier: ctx.entities.cooldownMultiplier ?? 1,
        goblinsPerLevel: ctx.dungeon.layout?.wfcMeta?.goblinsPerLevel ?? null,
        roomSizeMode: ctx.getRoomSizeMode?.() || ctx.dungeon.layout?.wfcMeta?.roomSizeMode || 'classic',
        autoTurnCamera: Boolean(ctx.controls.autoTurnCamera),
        autoTurnSpeed: ctx.controls.autoTurnSpeed ?? 0.65,
        smoothAnimation: isSmoothAnimation(),
      },
      stats: { ...ctx.entities.stats },
      activeProjectiles: ctx.entities.projectiles.length,
      bouncingProjectiles: ctx.entities.projectiles.filter((p) => p.bouncing).length,
      hoveredInteractTarget: ctx.entities.hoveredInteractTarget
        ? {
            kind: ctx.entities.hoveredInteractTarget.kind,
            x: ctx.entities.hoveredInteractTarget.ref.x,
            z: ctx.entities.hoveredInteractTarget.ref.z,
          }
        : null,
      interactHandVisible: Boolean(ctx.entities.interactHandGroup?.visible),
      activePuffs: ctx.effects.puffs.length,
      activeDebris: ctx.effects.debris.length,
      loadedModels: ctx.assets.loadedNames.length,
      isFinalFloor: Boolean(ctx.dungeon.layout?.isFinalFloor),
      exitLocked: Boolean(ctx.dungeon.exitLocked),
      finalBoss: ctx.entities.boss?.isFinalBoss
        ? {
            name: ctx.entities.boss.name,
            hp: ctx.entities.boss.hp,
            maxHp: ctx.entities.boss.maxHp,
            phase: ctx.entities.boss.bossPhase,
            dead: Boolean(ctx.entities.boss.dead),
            activeArenaKeystones: ctx.entities._countActiveArenaKeystones?.() ?? 0,
          }
        : null,
      goldenRelic: ctx.entities.goldenRelic
        ? {
            x: ctx.entities.goldenRelic.x,
            z: ctx.entities.goldenRelic.z,
            resolved: Boolean(ctx.entities.goldenRelic.resolved),
          }
        : null,
      relicOutcome: ctx.entities.relicOutcome || null,
      consoleErrors: ctx.errorCount(),
      roomsStatus: ctx.dungeon.layout
        ? ctx.dungeon.layout.rooms.map((r) => ({
            id: r.id,
            name: r.name,
            width: r.x1 - r.x0 + 1,
            height: r.z1 - r.z0 + 1,
            area: (r.x1 - r.x0 + 1) * (r.z1 - r.z0 + 1),
            sizeClass: r.sizeClass || 'standard',
            destructible: r.destructible,
            destroyed: !!r.destroyed,
            secret: !!r.secret,
          }))
        : [],
    };
  };

  window.__GAME_DEBUG__ = {
    setCleanMode,
    setWireframe,
    setCameraPreset,
    triggerShowcaseExplosion,
    triggerRoomCollapse,
    breachFirstSecretWall,
    openNearestChest,
    descendFloor,
    setFloor: (n) => ctx.setFloor?.(n),
    throwGasTest,
    triggerPentagramTest,
    disarmTrapsTest,
    openAlchemyStation,
    openRecipeBook,
    triggerExitScreen,
    quitToTitle,
    triggerSpecialTest,
    spawnTestCoinsNearThief,
    interactChest,
    loadSeed: (seed) => ctx.loadSeed?.(seed),
    setRoomSizeMode: (mode, reload = false) => ctx.setRoomSizeMode?.(mode, reload),
    skipIntro: () => ctx.skipIntro?.(),
    setPause: (flag) => ctx.setPause?.(flag),
    openHelpTab: (tab) => ctx.openHelpTab?.(tab),
    getTrapSummary,
    triggerTestBanter,
    teleportPlayerToTile,
    startGame: () => ctx.startGame(),
    getState,
    getPerfReport: () => ctx.perfMonitor?.buildReport?.() || null,
    openPerfModal: (reason) => ctx.openPerfModal?.(reason),
    simulatePerfIssue: (code = 'sustained_low_fps') => ctx.simulatePerfIssue?.(code),
    getOverrideCam: () => overrideCam,
    triggerThrowAnim,
    throwAt: (x, z, id = 'breach', bouncing = false) => ctx.entities.throwPotion(x, z, id, false, bouncing),
    defeatFinalBoss: () => {
      const b = ctx.entities.boss;
      if (!b || b.dead) return false;
      ctx.entities.damageGoblin(b, b.hp + 999, 1, 0, true);
      ctx.markRenderDirty?.(true);
      return true;
    },
    claimRelic: (wasBlasted = false) => ctx.entities.claimGoldenRelic?.(Boolean(wasBlasted)) ?? false,
    triggerVictory: (relicOutcome = 'clean') => ctx.triggerVictory?.(relicOutcome) ?? false,
  };

  return {
    getOverrideCam: () => overrideCam,
    isWireframeMode: () => isWireframe,
  };
}
